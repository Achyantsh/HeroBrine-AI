"""Builds and stores a user's plan."""

from __future__ import annotations

import logging
from datetime import datetime, time, timedelta, timezone
from typing import Any

import httpx
from google.genai import errors as genai_errors
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.ai.retry import AIBusyError
from app.models.commitment import Commitment
from app.models.enums import Status
from app.models.integration import Integration
from app.models.plan import Plan
from app.planner.assess import Assessment, ai_assessment, basic_assessment, is_fixed
from app.planner.schedule import Interval, Task, build_schedule
from app.services import google_calendar
from app.services.integration_errors import IntegrationError
from app.services.notification_service import OPEN_STATUSES, format_when
from app.services.profiles import Profile

logger = logging.getLogger(__name__)

# shortcut: beyond this many open commitments the least urgent are left out of the plan;
# raise it if people really keep more open (longer AI calls).
_MAX_COMMITMENTS = 40


def build_plan(
    db: Session, profile: Profile, days: int, start_hour: int, end_hour: int, focus: str
) -> dict[str, Any]:
    now = datetime.now(profile.zone)
    everything = list(db.scalars(select(Commitment).where(Commitment.user_id == profile.user_id)))
    commitments = sorted(
        (c for c in everything if c.status in OPEN_STATUSES),
        key=lambda c: (c.deadline is None, c.deadline or c.created_at),
    )
    left_out = len(commitments) - _MAX_COMMITMENTS
    commitments = commitments[:_MAX_COMMITMENTS]
    if not commitments:
        raise ValueError("There's nothing open to plan. Add a commitment first.")

    warnings = []
    if left_out > 0:
        warnings.append(f"{left_out} less urgent commitments were left out of this plan.")
    horizon = datetime.combine(now.date() + timedelta(days=days), time(0), profile.zone)
    try:
        calendar = _calendar_events(db, profile, now, horizon)
    except (IntegrationError, httpx.HTTPError):
        logger.warning("Planner could not read Google Calendar", exc_info=True)
        calendar = []
        warnings.append("Google Calendar couldn't be read, so this plan ignores your events there.")
    # the session shouldn't hold a database connection open through a long AI call
    db.commit()

    fixed = [c for c in commitments if is_fixed(c) and now <= c.deadline < horizon]
    busy: list[Interval] = [(_start(c), _end(c)) for c in fixed]
    busy += [
        (datetime.fromisoformat(e["start"]), datetime.fromisoformat(e["end"]))
        for e in calendar
        if e["busy"]
    ]

    def schedule(tasks: list[Task]):
        return build_schedule(tasks, busy, now, profile.zone, start_hour, end_hour, days)

    free = schedule([]).free_minutes
    ai = True
    try:
        assessment = ai_assessment(
            commitments,
            now,
            "\n".join(f"- {day:%a %d %b}: {m // 60}h {m % 60}m" for day, m in free.items()),
            track_record(everything, now),
            focus,
        )
    except (AIBusyError, genai_errors.APIError):
        logger.warning("Planner fell back to the basic assessment", exc_info=True)
        ai = False
        assessment = basic_assessment(commitments, now)

    return _assemble(
        commitments, fixed, calendar, assessment, schedule, now,
        {
            "ai": ai,
            "warnings": warnings,
            "timezone": str(profile.zone),
            "settings": {
                "days": days, "start_hour": start_hour, "end_hour": end_hour, "focus": focus,
            },
        },
    )


def _start(c: Commitment) -> datetime:
    assert c.deadline is not None
    return c.deadline


def _end(c: Commitment) -> datetime:
    return _start(c) + timedelta(minutes=c.estimated_duration or 60)


def _calendar_events(
    db: Session, profile: Profile, start: datetime, end: datetime
) -> list[dict[str, Any]]:
    connection = db.scalar(
        select(Integration).where(
            Integration.user_id == profile.user_id,
            Integration.provider == "google",
            Integration.status == "active",
        )
    )
    if connection is None or not google_calendar.is_configured():
        return []
    return google_calendar.outside_events(db, connection, start, end)


def track_record(commitments: list[Commitment], now: datetime) -> str:
    since = now - timedelta(days=30)
    # shortcut: updated_at stands in for "completed at"; editing a finished commitment
    # shifts it. Add a completed_at column if this needs to be exact.
    done = [c for c in commitments if c.status == Status.COMPLETED and c.updated_at >= since]
    late = [c for c in done if c.deadline and c.updated_at > c.deadline]
    overdue = [c for c in commitments if c.status in OPEN_STATUSES and c.deadline and c.deadline < now]
    if not done and not overdue:
        return "not enough history yet"
    return (
        f"{len(done)} finished in the last 30 days, {len(late)} of them after the deadline; "
        f"{len(overdue)} overdue now"
    )


def find_clashes(fixed: list[Commitment], calendar: list[dict[str, Any]], now: datetime) -> list[dict[str, str]]:
    """Things that happen at the same time. Exact, so not left to the AI."""
    slots = [(c.title, _start(c), _end(c), True) for c in fixed]
    slots += [
        (e["title"], datetime.fromisoformat(e["start"]), datetime.fromisoformat(e["end"]), False)
        for e in calendar
        if e["busy"]
    ]
    clashes = []
    for i, (title, start, end, ours) in enumerate(slots):
        for other, other_start, other_end, other_ours in slots[i + 1 :]:
            # an identical title is the same meeting captured in both places
            same = title.strip().lower() == other.strip().lower()
            if (ours or other_ours) and not same and start < other_end and other_start < end:
                clashes.append(
                    {
                        "kind": "conflict",
                        "title": "Two things at once",
                        "detail": f"“{title}” and “{other}” overlap {format_when(max(start, other_start), now)}.",
                    }
                )
    return clashes


def _assemble(commitments, fixed, calendar, assessment: Assessment, schedule, now, extra) -> dict[str, Any]:
    by_number = {t.number: t for t in assessment.tasks if 1 <= t.number <= len(commitments)}
    # anything the AI skipped still gets planned
    for t in basic_assessment(commitments, now).tasks:
        by_number.setdefault(t.number, t)

    tasks, details, passed = [], {}, []
    for number, c in enumerate(commitments, start=1):
        judged = by_number[number]
        cid = str(c.id)
        # the user's own estimate beats the AI's, except for fixed events, where it's the event's length
        minutes = judged.effort_minutes if is_fixed(c) else c.estimated_duration or judged.effort_minutes
        details[cid] = {
            "title": c.title,
            "category": c.category.value,
            "priority": c.priority.value,
            "deadline": c.deadline.isoformat() if c.deadline else None,
            "minutes": minutes,
            "reason": judged.reason,
            "steps": judged.steps[:4],
        }
        if is_fixed(c) and c.deadline < now:
            passed.append(cid)
        elif minutes > 0:
            tasks.append(
                Task(
                    id=cid,
                    minutes=min(minutes, 24 * 60),
                    score=max(0, min(judged.score, 100)),
                    deadline=c.deadline,
                    best_time=judged.best_time,
                    depends_on=[
                        str(commitments[n - 1].id)
                        for n in judged.depends_on
                        if 1 <= n <= len(commitments) and n != number
                    ],
                )
            )

    def local(moment: datetime) -> str:
        # one timezone everywhere, so the first 10 characters are the user's own date
        return moment.astimezone(now.tzinfo).isoformat()

    result = schedule(tasks)
    fixed_ids = {str(c.id) for c in commitments if is_fixed(c)}
    blocks = [
        {
            "id": f"{b.task_id}-{b.part}",
            "kind": "prep" if b.task_id in fixed_ids else "work",
            "commitment_id": b.task_id,
            "title": details[b.task_id]["title"],
            "start": b.start.isoformat(),
            "end": b.end.isoformat(),
            "part": b.part,
            "parts": b.parts,
        }
        for b in result.blocks
    ]
    blocks += [
        {
            "id": f"{c.id}-fixed", "kind": "fixed", "commitment_id": str(c.id), "title": c.title,
            "start": local(_start(c)), "end": local(_end(c)), "part": 1, "parts": 1,
        }
        for c in fixed
    ]
    blocks += [
        {
            "id": f"calendar-{e['id']}", "kind": "calendar", "commitment_id": None, "title": e["title"],
            "start": local(datetime.fromisoformat(e["start"])),
            "end": local(datetime.fromisoformat(e["end"])), "part": 1, "parts": 1,
        }
        for e in calendar
        if e["busy"]
    ]
    blocks.sort(key=lambda b: datetime.fromisoformat(b["start"]))

    return {
        **extra,
        "generated_at": now.astimezone(timezone.utc).isoformat(),
        "headline": assessment.headline,
        "summary": assessment.summary,
        "tasks": details,
        "blocks": blocks,
        "days": [{"date": d.isoformat(), "free_minutes": m} for d, m in result.free_minutes.items()],
        "at_risk": [{"commitment_id": s.task_id, "missing_minutes": s.missing_minutes} for s in result.at_risk],
        "later": [{"commitment_id": s.task_id, "missing_minutes": s.missing_minutes} for s in result.later],
        "passed": passed,
        "insights": find_clashes(fixed, calendar, now) + [i.model_dump() for i in assessment.insights[:5]],
    }


def save_plan(db: Session, user_id: str, data: dict[str, Any]) -> None:
    values = {"data": data, "created_at": datetime.now(timezone.utc)}
    db.execute(
        insert(Plan)
        .values(user_id=user_id, **values)
        .on_conflict_do_update(index_elements=["user_id"], set_=values)
    )
    db.commit()
