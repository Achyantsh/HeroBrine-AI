"""Connecting, syncing and disconnecting Google Calendar and Slack."""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Any, Literal

import httpx
from cryptography.fernet import InvalidToken
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.auth.dependencies import get_user_id
from app.core.config import settings
from app.core.security import read_state, sign_state
from app.database.session import get_db
from app.models.integration import Integration
from app.services import google_calendar, slack_service
from app.services.integration_errors import IntegrationError, ReconnectNeeded
from app.services.profiles import get_profile
from app.services.worker import PROVIDERS, run_connection

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/integrations", tags=["Integrations"])

Provider = Literal["google", "slack"]


class SlackChannel(BaseModel):
    id: str = Field(pattern=r"^[A-Z0-9]{1,30}$")
    name: str = Field(max_length=200)


class ChannelSelection(BaseModel):
    channels: list[SlackChannel] = Field(max_length=slack_service.MAX_CHANNELS)


class OAuthReturn(BaseModel):
    code: str = Field(max_length=2000)
    state: str = Field(max_length=2000)


def _redirect_uri() -> str:
    return f"{settings.FRONTEND_URL.rstrip('/')}/integrations/callback"


def _find(db: Session, user_id: str, provider: str) -> Integration | None:
    return db.scalar(
        select(Integration).where(Integration.user_id == user_id, Integration.provider == provider)
    )


def _require(db: Session, user_id: str, provider: str) -> Integration:
    connection = _find(db, user_id, provider)
    if connection is None:
        raise HTTPException(404, "This account isn't connected.")
    return connection


def _describe(provider: str, connection: Integration | None) -> dict[str, Any]:
    return {
        "provider": provider,
        "available": PROVIDERS[provider].is_configured(),
        "connected": connection is not None,
        "status": connection.status if connection else None,
        "label": connection.label if connection else None,
        "last_synced_at": connection.last_synced_at if connection else None,
        "last_error": connection.last_error if connection else None,
        "channels": connection.settings.get("channels", []) if connection else [],
    }


@router.get("")
def list_integrations(
    user_id: str = Depends(get_user_id), db: Session = Depends(get_db)
) -> list[dict[str, Any]]:
    mine = {
        c.provider: c for c in db.scalars(select(Integration).where(Integration.user_id == user_id))
    }
    return [_describe(p, mine.get(p)) for p in PROVIDERS]


@router.post("/{provider}/connect")
def connect(provider: Provider, user_id: str = Depends(get_user_id)) -> dict[str, str]:
    module = PROVIDERS[provider]
    if not module.is_configured():
        raise HTTPException(503, "This connection isn't set up on the server yet.")
    return {"url": module.authorize_url(sign_state(user_id, provider), _redirect_uri())}


@router.post("/callback")
def finish_connection(
    payload: OAuthReturn, user_id: str = Depends(get_user_id), db: Session = Depends(get_db)
) -> dict[str, Any]:
    try:
        provider = read_state(payload.state, user_id)
        values = PROVIDERS[provider].exchange_code(payload.code, _redirect_uri())
    except (ValueError, IntegrationError) as exc:
        raise HTTPException(400, str(exc)) from exc
    except httpx.HTTPError as exc:
        raise HTTPException(503, "The service isn't responding. Please try again.") from exc

    values |= {
        "status": "active",
        "last_error": None,
        "last_synced_at": None,
        "created_at": datetime.now(timezone.utc),
    }
    existing = _find(db, user_id, provider)
    if existing and existing.external_id != values.get("external_id"):
        values["settings"] = {}  # another Slack account: its channels don't carry over
    db.execute(
        insert(Integration)
        .values(user_id=user_id, provider=provider, **{"settings": {}, **values})
        .on_conflict_do_update(constraint="uq_integrations_provider", set_=values)
    )
    db.commit()
    return _describe(provider, _require(db, user_id, provider))


@router.post("/{provider}/sync")
def sync_now(
    provider: Provider, user_id: str = Depends(get_user_id), db: Session = Depends(get_db)
) -> dict[str, Any]:
    connection = _require(db, user_id, provider)
    try:
        run_connection(db, connection, get_profile(db, user_id))
    except ReconnectNeeded as exc:
        raise HTTPException(409, str(exc)) from exc
    except IntegrationError as exc:
        raise HTTPException(502, str(exc)) from exc
    return _describe(provider, connection)


@router.delete("/{provider}", status_code=204, response_model=None)
def disconnect(
    provider: Provider, user_id: str = Depends(get_user_id), db: Session = Depends(get_db)
) -> None:
    connection = _require(db, user_id, provider)
    try:
        PROVIDERS[provider].revoke(connection)
    except (IntegrationError, InvalidToken, httpx.HTTPError):
        # already revoked, or unreachable: forgetting our copy is what matters
        logger.warning("Could not revoke %s access", provider, exc_info=True)
    db.delete(connection)
    db.commit()


@router.get("/slack/channels")
def slack_channels(
    user_id: str = Depends(get_user_id), db: Session = Depends(get_db)
) -> list[dict[str, str]]:
    connection = _require(db, user_id, "slack")
    try:
        return slack_service.list_conversations(connection)
    except IntegrationError as exc:
        raise HTTPException(502, str(exc)) from exc
    except httpx.HTTPError as exc:
        raise HTTPException(503, "Slack isn't responding. Please try again.") from exc


@router.put("/slack/channels")
def choose_slack_channels(
    payload: ChannelSelection, user_id: str = Depends(get_user_id), db: Session = Depends(get_db)
) -> dict[str, Any]:
    connection = _require(db, user_id, "slack")
    kept = {c.id for c in payload.channels}
    cursors = connection.settings.get("cursors", {})
    connection.settings = {
        "channels": [c.model_dump() for c in payload.channels],
        "cursors": {k: v for k, v in cursors.items() if k in kept},
    }
    db.commit()
    return _describe("slack", connection)


@router.get("/google/events")
def google_events(
    start: datetime,
    end: datetime,
    user_id: str = Depends(get_user_id),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    """The user's own calendar events, for the Calendar page."""
    if start.tzinfo is None or end.tzinfo is None or not timedelta() < end - start < timedelta(days=100):
        raise HTTPException(400, "Choose a range of up to 100 days, with a timezone.")
    connection = _find(db, user_id, "google")
    if connection is None or connection.status != "active" or not google_calendar.is_configured():
        return []
    try:
        return google_calendar.outside_events(db, connection, start, end)
    except IntegrationError as exc:
        raise HTTPException(502, str(exc)) from exc
    except httpx.HTTPError as exc:
        raise HTTPException(503, "Google Calendar isn't responding.") from exc
