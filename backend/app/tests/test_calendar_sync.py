"""What the Google Calendar sync decides to do."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from uuid import uuid4
from zoneinfo import ZoneInfo

from app.models.commitment import Commitment
from app.models.enums import Category, Priority, Status
from app.services.google_calendar import event_body, event_id, plan_changes

NOW = datetime(2026, 12, 22, 9, 0, tzinfo=timezone.utc)
IST = ZoneInfo("Asia/Kolkata")


def commitment(**values) -> Commitment:
    defaults = dict(
        id=uuid4(), user_id="u", title="Send report", description=None, status=Status.PENDING,
        priority=Priority.MEDIUM, category=Category.OTHER, estimated_duration=None,
        deadline=NOW + timedelta(days=1, microseconds=123),
    )
    return Commitment(**{**defaults, **values})


def synced(c: Commitment) -> dict:
    return {"id": event_id(c.id), **event_body(c)}


def kinds(commitments, events) -> list[str]:
    return [c.kind for c in plan_changes(commitments, events, NOW, IST)]


def test_new_changed_and_unchanged() -> None:
    c = commitment()
    assert kinds([c], []) == ["insert"]
    event = synced(c)
    assert kinds([c], [event]) == []
    c.title = "Send final report"
    assert kinds([c], [event]) == ["update"]


def test_moving_the_event_in_google_moves_the_deadline() -> None:
    c = commitment()
    event = synced(c)
    event["start"] = {"dateTime": "2026-12-25T18:00:00+05:30"}
    [change] = plan_changes([c], [event], NOW, IST)
    assert change.kind == "pull"
    assert change.deadline == datetime(2026, 12, 25, 18, 0, tzinfo=IST)

    event["start"] = {"date": "2026-12-26"}  # made all-day: keeps its time
    [change] = plan_changes([c], [event], NOW, IST)
    assert change.deadline.astimezone(IST).time() == c.deadline.astimezone(IST).time()

    c.deadline += timedelta(hours=2)  # changed on both sides: the app wins
    assert kinds([c], [event]) == ["update"]


def test_deleted_in_google_stays_deleted_until_the_deadline_changes() -> None:
    c = commitment()
    event = {**synced(c), "status": "cancelled"}
    assert kinds([c], [event]) == []
    c.deadline += timedelta(days=1)
    assert kinds([c], [event]) == ["update"]


def test_removals() -> None:
    c = commitment()
    event = synced(c)
    assert kinds([], [event]) == ["delete"]
    assert kinds([], [{**event, "status": "cancelled"}]) == []
    c.deadline = None
    assert kinds([c], [event]) == ["delete"]


def test_finished_and_old_commitments_get_no_new_event() -> None:
    old = commitment(deadline=NOW - timedelta(days=9))
    done = commitment(status=Status.COMPLETED)
    assert kinds([old, done], []) == []
