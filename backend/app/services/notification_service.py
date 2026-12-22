"""Reminders, the daily digest, and delivery to Discord."""

from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from uuid import UUID

import httpx
from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.commitment import Commitment
from app.models.enums import Status
from app.models.notification import Notification
from app.services.profiles import Profile, get_profile

logger = logging.getLogger(__name__)

OPEN_STATUSES = (Status.PENDING, Status.IN_PROGRESS)
_DAY = timedelta(hours=24)
_HOUR = timedelta(hours=1)
_DIGEST_LINES = 8
# A digest that would be this late is skipped, so nobody gets "today" at 11 PM.
_DIGEST_WINDOW_HOURS = 4


@dataclass(frozen=True)
class Draft:
    type: str
    title: str
    dedupe_key: str
    body: str | None = None
    link: str | None = "/commitments"
    commitment_id: UUID | None = None


def format_when(moment: datetime, now: datetime) -> str:
    """'today at 5:00 PM', 'tomorrow at 9:00 AM', 'Fri 25 Dec at 6:00 PM' (in now's zone)."""
    local = moment.astimezone(now.tzinfo)
    clock = local.strftime("%I:%M %p").lstrip("0")
    days = (local.date() - now.date()).days
    day = {0: "today", 1: "tomorrow", -1: "yesterday"}.get(days)
    return f"{day or f'{local:%a} {local.day} {local:%b}'} at {clock}"


def due_reminders(commitments: list[Commitment], now: datetime) -> list[Draft]:
    """Reminders for open commitments: a day before, an hour before, and once overdue."""
    drafts = []
    for c in commitments:
        if c.deadline is None or c.status not in OPEN_STATUSES:
            continue
        left = c.deadline - now
        # Keyed by deadline, so moving a commitment earns it fresh reminders.
        # No reminder for a threshold already behind it when it was added.
        def key(kind: str) -> str:
            return f"{kind}:{c.id}:{int(c.deadline.timestamp())}"

        when = format_when(c.deadline, now)
        if -_DAY < left <= timedelta(0) and c.created_at < c.deadline:
            drafts.append(
                Draft("overdue", f"Overdue: {c.title}", key("overdue"), f"It was due {when}.", commitment_id=c.id)
            )
        elif timedelta(0) < left <= _HOUR and c.created_at <= c.deadline - _HOUR:
            drafts.append(
                Draft("due_soon", f"Due within the hour: {c.title}", key("due1"), f"Due {when}.", commitment_id=c.id)
            )
        elif _HOUR < left <= _DAY and c.created_at <= c.deadline - _DAY:
            drafts.append(
                Draft("due_tomorrow", f"Coming up: {c.title}", key("due24"), f"Due {when}.", commitment_id=c.id)
            )
    return drafts


def daily_digest(commitments: list[Commitment], now: datetime, digest_hour: int) -> Draft | None:
    """One summary of everything still open, at the user's chosen local hour."""
    if not digest_hour <= now.hour < digest_hour + _DIGEST_WINDOW_HOURS:
        return None
    still_open = [c for c in commitments if c.status in OPEN_STATUSES]
    if not still_open:
        return None

    still_open.sort(key=lambda c: (c.deadline is None, c.deadline or c.created_at))
    overdue = [c for c in still_open if c.deadline and c.deadline < now]
    today = [
        c
        for c in still_open
        if c.deadline and c.deadline >= now and c.deadline.astimezone(now.tzinfo).date() == now.date()
    ]
    counts = [f"{len(today)} due today"] if today else []
    if overdue:
        counts.append(f"{len(overdue)} overdue")
    counts.append(f"{len(still_open)} open")

    lines = [
        f"• {c.title}" + (f" ({format_when(c.deadline, now)})" if c.deadline else "")
        for c in still_open[:_DIGEST_LINES]
    ]
    if len(still_open) > _DIGEST_LINES:
        lines.append(f"and {len(still_open) - _DIGEST_LINES} more")
    return Draft(
        "digest",
        f"Your day: {', '.join(counts)}",
        f"digest:{now.date().isoformat()}",
        "\n".join(lines)[:2000],
        link="/dashboard",
    )


def notify(db: Session, profile: Profile, draft: Draft) -> bool:
    """Save a notification once. Returns False when this event was already notified."""
    to_discord = bool(
        profile.notifications_enabled and profile.discord_notifications and profile.discord_id
    )
    result = db.execute(
        insert(Notification)
        .values(
            user_id=profile.user_id,
            type=draft.type,
            title=draft.title[:300],
            body=draft.body,
            link=draft.link,
            commitment_id=draft.commitment_id,
            dedupe_key=draft.dedupe_key,
            discord_status="pending" if to_discord else "skipped",
        )
        .on_conflict_do_nothing(constraint="uq_notifications_dedupe")
    )
    db.commit()
    return result.rowcount == 1


def create_reminders(db: Session, profile: Profile) -> None:
    if not profile.notifications_enabled:
        return
    now = datetime.now(profile.zone)
    commitments = list(
        db.scalars(
            select(Commitment).where(
                Commitment.user_id == profile.user_id, Commitment.status.in_(OPEN_STATUSES)
            )
        )
    )
    drafts = due_reminders(commitments, now)
    if profile.daily_digest and (digest := daily_digest(commitments, now, profile.digest_hour)):
        drafts.append(digest)
    for draft in drafts:
        notify(db, profile, draft)


class DiscordError(RuntimeError):
    """Discord refused the message for good (for example, the user's DMs are closed)."""


def send_discord_dm(discord_id: str, notification: Notification) -> None:
    headers = {"Authorization": f"Bot {settings.DISCORD_BOT_TOKEN}"}
    link = f"\n<{settings.FRONTEND_URL.rstrip('/')}{notification.link}>" if notification.link else ""
    body = f"\n{notification.body}" if notification.body else ""
    with httpx.Client(base_url="https://discord.com/api/v10", headers=headers, timeout=15) as http:
        channel = http.post("/users/@me/channels", json={"recipient_id": discord_id})
        if channel.is_success:
            channel = http.post(
                f"/channels/{channel.json()['id']}/messages",
                json={
                    "content": f"**{notification.title}**{body}"[:1800] + link,
                    # titles can come from other people's messages
                    "allowed_mentions": {"parse": []},
                },
            )
    if channel.status_code in (400, 403, 404):
        raise DiscordError(channel.text[:300])
    channel.raise_for_status()


def deliver_to_discord(db: Session) -> None:
    """Send waiting notifications. Only one worker runs at a time (see worker.py)."""
    if not settings.DISCORD_BOT_TOKEN:
        return
    # Older ones are stale news after an outage.
    cutoff = datetime.now(timezone.utc) - timedelta(hours=6)
    waiting = list(
        db.scalars(
            select(Notification)
            .where(Notification.discord_status == "pending", Notification.created_at > cutoff)
            .order_by(Notification.created_at)
            .limit(50)
        )
    )
    for notification in waiting:
        discord_id = get_profile(db, notification.user_id).discord_id
        try:
            if discord_id:
                send_discord_dm(discord_id, notification)
            notification.discord_status = "sent" if discord_id else "skipped"
        except DiscordError as exc:
            logger.warning("Discord refused notification %s: %s", notification.id, exc)
            notification.discord_status = "failed"
        except httpx.HTTPError as exc:
            # Rate limit or outage: leave it pending for the next run.
            logger.warning("Discord unavailable: %s", type(exc).__name__)
            return
        db.commit()


def mark_read(db: Session, user_id: str) -> None:
    db.execute(
        update(Notification)
        .where(Notification.user_id == user_id, Notification.read_at.is_(None))
        .values(read_at=datetime.now(timezone.utc))
    )
    db.commit()
