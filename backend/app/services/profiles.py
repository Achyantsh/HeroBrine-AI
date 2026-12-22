"""Read-only view of the Supabase profiles table."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import text
from sqlalchemy.orm import Session


@dataclass(frozen=True)
class Profile:
    user_id: str
    full_name: str | None = None
    timezone: str = "UTC"
    discord_id: str | None = None
    notifications_enabled: bool = True
    discord_notifications: bool = True
    daily_digest: bool = True
    digest_hour: int = 8

    @property
    def zone(self) -> ZoneInfo:
        # the timezone is free text in Settings, so it can be a typo
        try:
            return ZoneInfo(self.timezone.strip())
        except (KeyError, ValueError, OSError):
            return ZoneInfo("UTC")


def _to_profile(user_id: str, row: dict[str, Any] | None) -> Profile:
    known = {
        key: value
        for key, value in (row or {}).items()
        if key in Profile.__dataclass_fields__ and value is not None
    }
    return Profile(user_id=user_id, **known)


def get_profile(db: Session, user_id: str) -> Profile:
    row = db.execute(
        text("SELECT to_jsonb(p) FROM public.profiles p WHERE p.id::text = :id"), {"id": user_id}
    ).scalar()
    return _to_profile(user_id, row)


def profiles_with_commitments(db: Session) -> list[Profile]:
    rows = db.execute(
        text(
            "SELECT c.user_id, to_jsonb(p) FROM "
            "(SELECT DISTINCT user_id FROM commitments WHERE user_id IS NOT NULL) c "
            "LEFT JOIN public.profiles p ON p.id::text = c.user_id"
        )
    )
    return [_to_profile(user_id, row) for user_id, row in rows]
