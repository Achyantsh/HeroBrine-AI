"""When reminders and the daily digest fire."""

from __future__ import annotations

from datetime import datetime, timedelta
from uuid import uuid4
from zoneinfo import ZoneInfo

import pytest

from app.models.commitment import Commitment
from app.models.enums import Category, Priority, Status
from app.services.notification_service import daily_digest, due_reminders, format_when
from app.services.profiles import Profile

NOW = datetime(2026, 12, 22, 9, 0, tzinfo=ZoneInfo("Asia/Kolkata"))


def commitment(deadline_in: timedelta | None, created_ago=timedelta(days=9), status=Status.PENDING):
    return Commitment(
        id=uuid4(),
        user_id="u",
        title="Send report",
        status=status,
        priority=Priority.MEDIUM,
        category=Category.OTHER,
        deadline=NOW + deadline_in if deadline_in is not None else None,
        created_at=NOW - created_ago,
    )


@pytest.mark.parametrize(
    "deadline_in,created_ago,expected",
    [
        (timedelta(hours=20), timedelta(days=9), ["due_tomorrow"]),
        (timedelta(minutes=40), timedelta(days=9), ["due_soon"]),
        (timedelta(hours=-2), timedelta(days=9), ["overdue"]),
        (timedelta(days=3), timedelta(days=9), []),
        (timedelta(days=-5), timedelta(days=9), []),  # no flood of old news on the first run
        (timedelta(hours=3), timedelta(minutes=5), []),  # just added: the user knows
        (None, timedelta(days=9), []),
    ],
)
def test_reminder_timing(deadline_in, created_ago, expected) -> None:
    assert [d.type for d in due_reminders([commitment(deadline_in, created_ago)], NOW)] == expected


def test_finished_commitments_are_silent_and_a_new_deadline_reminds_again() -> None:
    assert not due_reminders([commitment(timedelta(hours=2), status=Status.COMPLETED)], NOW)
    c = commitment(timedelta(hours=20))
    first = due_reminders([c], NOW)[0].dedupe_key
    c.deadline += timedelta(hours=1)
    assert due_reminders([c], NOW)[0].dedupe_key != first


def test_digest_counts_and_window() -> None:
    items = [commitment(timedelta(hours=5)), commitment(timedelta(hours=-30)), commitment(None)]
    digest = daily_digest(items, NOW, digest_hour=8)
    assert digest and digest.title == "Your day: 1 due today, 1 overdue, 3 open"
    assert daily_digest(items, NOW, digest_hour=10) is None
    assert daily_digest(items, NOW.replace(hour=23), digest_hour=8) is None
    assert daily_digest([], NOW, digest_hour=8) is None


def test_times_are_in_the_users_zone_and_bad_zones_fall_back() -> None:
    utc = datetime(2026, 12, 22, 11, 30, tzinfo=ZoneInfo("UTC"))
    assert format_when(utc, NOW) == "today at 5:00 PM"
    assert str(Profile("u", timezone="Asia/Kolkatta").zone) == "UTC"
