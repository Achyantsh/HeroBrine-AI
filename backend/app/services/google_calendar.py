"""Two-way Google Calendar sync.

Commitments with a deadline become events. Moving one of those events in
Google Calendar moves the commitment's deadline. All sync state lives on the
events themselves (extendedProperties), so there is nothing to drift.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from typing import Any, Literal
from urllib.parse import urlencode
from uuid import UUID
from zoneinfo import ZoneInfo

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import decrypt, encrypt
from app.models.commitment import Commitment
from app.models.enums import Category, Status
from app.models.integration import Integration
from app.services.integration_errors import IntegrationError, ReconnectNeeded
from app.services.notification_service import Draft, format_when, notify
from app.services.profiles import Profile

SCOPE = "https://www.googleapis.com/auth/calendar.events"
_TOKEN_URL = "https://oauth2.googleapis.com/token"
_EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events"
_DEFAULT_MINUTES = 60  # same length the app's own calendar page shows
_LOOK_BACK = timedelta(days=30)

# These happen at a set time; everything else is a due date and shouldn't show as "busy".
FIXED_CATEGORIES = (Category.MEETING, Category.INTERVIEW, Category.EXAM, Category.EVENT)


def is_configured() -> bool:
    return bool(settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET)


# --- account connection -------------------------------------------------------


def authorize_url(state: str, redirect_uri: str) -> str:
    return "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode(
        {
            "client_id": settings.GOOGLE_CLIENT_ID,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": SCOPE,
            "access_type": "offline",
            "prompt": "consent",  # Google only returns a refresh token with this
            "state": state,
        }
    )


def exchange_code(code: str, redirect_uri: str) -> dict[str, Any]:
    """Return Integration column values for a finished Google sign-in."""
    data = _token_request(
        {"grant_type": "authorization_code", "code": code, "redirect_uri": redirect_uri}
    )
    # Google lets people untick the calendar permission on the consent screen.
    if SCOPE not in data.get("scope", "").split() or "refresh_token" not in data:
        raise IntegrationError("Calendar access wasn't granted. Connect again and tick the calendar box.")
    return {
        "access_token": encrypt(data["access_token"]),
        "refresh_token": encrypt(data["refresh_token"]),
        "expires_at": _expiry(data),
        "label": "Primary calendar",
    }


def revoke(connection: Integration) -> None:
    token = decrypt(connection.refresh_token or connection.access_token)
    httpx.post("https://oauth2.googleapis.com/revoke", data={"token": token}, timeout=10)


def _expiry(data: dict[str, Any]) -> datetime:
    return datetime.now(timezone.utc) + timedelta(seconds=data["expires_in"])


def _token_request(form: dict[str, str]) -> dict[str, Any]:
    response = httpx.post(
        _TOKEN_URL,
        data={
            "client_id": settings.GOOGLE_CLIENT_ID,
            "client_secret": settings.GOOGLE_CLIENT_SECRET,
            **form,
        },
        timeout=15,
    )
    if response.status_code == 400 and response.json().get("error") == "invalid_grant":
        raise ReconnectNeeded("Google Calendar access expired. Please connect it again.")
    if not response.is_success:
        raise IntegrationError(f"Google sign-in failed ({response.status_code}).")
    return response.json()


def _access_token(db: Session, connection: Integration) -> str:
    if connection.expires_at and connection.expires_at > datetime.now(timezone.utc) + timedelta(minutes=1):
        return decrypt(connection.access_token)
    data = _token_request(
        {"grant_type": "refresh_token", "refresh_token": decrypt(connection.refresh_token or "")}
    )
    connection.access_token = encrypt(data["access_token"])
    connection.expires_at = _expiry(data)
    db.commit()
    return data["access_token"]


class _Calendar:
    def __init__(self, token: str) -> None:
        self.http = httpx.Client(headers={"Authorization": f"Bearer {token}"}, timeout=20)

    def __enter__(self) -> _Calendar:
        return self

    def __exit__(self, *_: object) -> None:
        self.http.close()

    def request(self, method: str, path: str = "", **kwargs: Any) -> httpx.Response:
        response = self.http.request(method, f"{_EVENTS_URL}{path}", **kwargs)
        if response.status_code == 401:
            raise ReconnectNeeded("Google Calendar access was removed. Please connect it again.")
        return response

    def list(self, params: dict[str, Any]) -> list[dict[str, Any]]:
        events: list[dict[str, Any]] = []
        page: str | None = None
        while True:
            query = {**params, "maxResults": 250, **({"pageToken": page} if page else {})}
            response = _ok(self.request("GET", params=query))
            data = response.json()
            events += data.get("items", [])
            page = data.get("nextPageToken")
            if not page:
                return events


def _ok(response: httpx.Response) -> httpx.Response:
    if not response.is_success:
        raise IntegrationError(f"Google Calendar returned an error ({response.status_code}).")
    return response


# --- deciding what to change (pure, tested) -----------------------------------


@dataclass(frozen=True)
class Change:
    kind: Literal["insert", "update", "delete", "pull"]
    event_id: str
    commitment: Commitment | None = None
    deadline: datetime | None = None  # for "pull": the time chosen in Google


def event_id(commitment_id: UUID) -> str:
    # Google allows a-v and 0-9 in event IDs, so a hex UUID fits. A fixed ID means
    # a repeated sync can never create the same event twice.
    return commitment_id.hex


def _stamp(moment: datetime) -> str:
    return moment.astimezone(timezone.utc).replace(microsecond=0).isoformat()


def event_body(c: Commitment) -> dict[str, Any]:
    assert c.deadline is not None
    end = c.deadline + timedelta(minutes=c.estimated_duration or _DEFAULT_MINUTES)
    body: dict[str, Any] = {
        "summary": f"✓ {c.title}" if c.status == Status.COMPLETED else c.title,
        "description": c.description or "",
        "start": {"dateTime": _stamp(c.deadline)},
        "end": {"dateTime": _stamp(end)},
        "transparency": "opaque" if c.category in FIXED_CATEGORIES else "transparent",
        "status": "confirmed",
    }
    fingerprint = hashlib.sha256(repr(sorted(body.items())).encode()).hexdigest()[:16]
    body["extendedProperties"] = {
        # the owner, so two HeroBrine users sharing one Google account can't touch each other's events
        "private": {"herobrine": c.user_id, "deadline": _stamp(c.deadline), "fp": fingerprint}
    }
    return body


def _event_start(event: dict[str, Any], deadline: datetime, zone: ZoneInfo) -> datetime | None:
    start = event.get("start", {})
    if start.get("dateTime"):
        return datetime.fromisoformat(start["dateTime"])
    if start.get("date"):  # made all-day in Google: keep the old time of day
        return datetime.combine(
            date.fromisoformat(start["date"]), deadline.astimezone(zone).time(), zone
        )
    return None


def plan_changes(
    commitments: list[Commitment], events: list[dict[str, Any]], now: datetime, zone: ZoneInfo
) -> list[Change]:
    by_id = {event_id(c.id): c for c in commitments}
    events_by_id = {e["id"]: e for e in events}
    changes = []

    for eid, event in events_by_id.items():
        if eid not in by_id and event.get("status") != "cancelled":
            changes.append(Change("delete", eid))

    for eid, c in by_id.items():
        event = events_by_id.get(eid)
        wanted = c.deadline is not None and c.status != Status.CANCELLED

        if event is None:
            # Finished or long-past commitments don't need a new event.
            if wanted and c.status != Status.COMPLETED and c.deadline > now - timedelta(days=1):
                changes.append(Change("insert", eid, c))
            continue

        removed = event.get("status") == "cancelled"
        if not wanted:
            if not removed:
                changes.append(Change("delete", eid))
            continue

        saved = event.get("extendedProperties", {}).get("private", {})
        unchanged_here = saved.get("deadline") == _stamp(c.deadline)
        if removed:
            # Deleted in Google: respect that until the deadline changes in the app.
            if not unchanged_here:
                changes.append(Change("update", eid, c))
            continue

        start = _event_start(event, c.deadline, zone)
        if unchanged_here and start and _stamp(start) != saved["deadline"]:
            changes.append(Change("pull", eid, c, start))
        elif saved.get("fp") != event_body(c)["extendedProperties"]["private"]["fp"]:
            changes.append(Change("update", eid, c))
    return changes


# --- running it ---------------------------------------------------------------


def sync(db: Session, connection: Integration, profile: Profile) -> None:
    now = datetime.now(timezone.utc)
    commitments = list(
        db.scalars(select(Commitment).where(Commitment.user_id == connection.user_id))
    )
    with _Calendar(_access_token(db, connection)) as calendar:
        events = calendar.list(
            {
                "privateExtendedProperty": f"herobrine={connection.user_id}",
                "showDeleted": "true",
                "timeMin": (now - _LOOK_BACK).isoformat(),
            }
        )
        for change in plan_changes(commitments, events, now, profile.zone):
            _apply(db, calendar, change, profile)

    connection.last_synced_at = now
    connection.last_error = None
    db.commit()


def _apply(db: Session, calendar: _Calendar, change: Change, profile: Profile) -> None:
    path = f"/{change.event_id}"
    if change.kind == "delete":
        response = calendar.request("DELETE", path)
        if response.status_code not in (404, 410):
            _ok(response)
        return

    c = change.commitment
    assert c is not None
    if change.kind == "pull":
        assert change.deadline is not None
        c.deadline = change.deadline
        c.updated_at = datetime.now(timezone.utc)
        db.commit()
        if profile.notifications_enabled:
            when = format_when(change.deadline, datetime.now(profile.zone))
            notify(
                db,
                profile,
                Draft(
                    "calendar",
                    f"Moved: {c.title}",
                    f"moved:{c.id}:{int(change.deadline.timestamp())}",
                    f"Now {when}, because you moved it in Google Calendar.",
                    commitment_id=c.id,
                ),
            )

    if change.kind == "insert":
        response = calendar.request("POST", json={"id": change.event_id, **event_body(c)})
        if response.status_code != 409:
            _ok(response)
            return
        # The event exists but wasn't listed: older than the look-back, or deleted by the user.
        existing = _ok(calendar.request("GET", path)).json()
        saved = existing.get("extendedProperties", {}).get("private", {})
        if existing.get("status") == "cancelled" and saved.get("deadline") == _stamp(c.deadline):
            return
    _ok(calendar.request("PATCH", path, json=event_body(c)))


def outside_events(
    db: Session, connection: Integration, start: datetime, end: datetime
) -> list[dict[str, Any]]:
    """The user's own calendar events, without the ones HeroBrine created."""
    with _Calendar(_access_token(db, connection)) as calendar:
        events = calendar.list(
            {
                "singleEvents": "true",
                "orderBy": "startTime",
                "timeMin": start.isoformat(),
                "timeMax": end.isoformat(),
            }
        )
    result = []
    for event in events:
        if event.get("extendedProperties", {}).get("private", {}).get("herobrine"):
            continue
        all_day = "date" in event.get("start", {})
        field = "date" if all_day else "dateTime"
        result.append(
            {
                "id": event["id"],
                "title": event.get("summary") or "Busy",
                "start": event["start"][field],
                "end": event["end"][field],
                "all_day": all_day,
                "busy": not all_day and event.get("transparency") != "transparent",
                "url": event.get("htmlLink"),
            }
        )
    return result
