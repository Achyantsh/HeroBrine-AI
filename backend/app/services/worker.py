"""Background loop: reminders, calendar sync, Slack scans and Discord delivery."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Callable
from datetime import datetime, timedelta, timezone

import httpx
from cryptography.fernet import InvalidToken
from google.genai import errors as genai_errors
from sqlalchemy import or_, select, text
from sqlalchemy.orm import Session

from app.ai.retry import AIBusyError
from app.database.session import SessionLocal, engine
from app.models.integration import Integration
from app.services import google_calendar, slack_service
from app.services.integration_errors import IntegrationError, ReconnectNeeded
from app.services.notification_service import (
    Draft,
    create_reminders,
    deliver_to_discord,
    notify,
)
from app.services.profiles import Profile, get_profile, profiles_with_commitments

logger = logging.getLogger(__name__)

TICK_SECONDS = 300
# Every scan with new messages costs one Gemini request, and the free tier is small.
SLACK_EVERY = timedelta(minutes=30)
_LOCK_ID = 7_240_501  # any number, the same in every process

PROVIDERS = {"google": google_calendar, "slack": slack_service}
_NAMES = {"google": "Google Calendar", "slack": "Slack"}


def run_connection(db: Session, connection: Integration, profile: Profile) -> None:
    """Sync one account and record how it went. Raises IntegrationError or AI errors."""
    try:
        if connection.provider == "google":
            google_calendar.sync(db, connection, profile)
        else:
            slack_service.scan(db, connection, profile)
    except (ReconnectNeeded, InvalidToken) as exc:
        db.rollback()
        name = _NAMES[connection.provider]
        connection.status = "error"
        connection.last_error = f"{name} access ended. Please connect it again."
        db.commit()
        notify(
            db,
            profile,
            Draft(
                "integration",
                f"{name} disconnected",
                f"disconnected:{connection.id}:{int(connection.created_at.timestamp())}",
                "Connect it again on your Profile page to keep it in sync.",
                link="/profile",
            ),
        )
        raise ReconnectNeeded(connection.last_error) from exc
    except (IntegrationError, httpx.HTTPError) as exc:
        db.rollback()
        message = str(exc) if isinstance(exc, IntegrationError) else "The service didn't respond."
        connection.last_error = message[:500]
        db.commit()
        raise IntegrationError(message) from exc


def _guarded(label: str, work: Callable[[Session], None]) -> None:
    """One user's failure must not stop everyone else's reminders."""
    try:
        with SessionLocal() as db:
            work(db)
    except (IntegrationError, AIBusyError, genai_errors.APIError) as exc:
        logger.warning("%s: %s", label, exc)
    except Exception:
        logger.exception("%s failed", label)


def run_tick() -> None:
    with engine.connect() as lock:
        # A deploy briefly runs two servers; only one may work at a time.
        if not lock.scalar(text("SELECT pg_try_advisory_lock(:id)"), {"id": _LOCK_ID}):
            return
        lock.commit()
        try:
            _work()
        finally:
            lock.execute(text("SELECT pg_advisory_unlock(:id)"), {"id": _LOCK_ID})
            lock.commit()


def _work() -> None:
    with SessionLocal() as db:
        profiles = profiles_with_commitments(db)
        slack_due = datetime.now(timezone.utc) - SLACK_EVERY
        ready = [p for p, module in PROVIDERS.items() if module.is_configured()]
        connection_ids = db.scalars(
            select(Integration.id).where(
                Integration.status == "active",
                Integration.provider.in_(ready),
                or_(
                    Integration.provider != "slack",
                    Integration.last_synced_at.is_(None),
                    Integration.last_synced_at < slack_due,
                ),
            )
        ).all()

    for connection_id in connection_ids:

        def sync(db: Session, connection_id=connection_id) -> None:
            connection = db.get(Integration, connection_id)
            if connection:  # not disconnected meanwhile
                run_connection(db, connection, get_profile(db, connection.user_id))

        _guarded(f"Sync {connection_id}", sync)

    # After the sync, so a deadline moved in Google Calendar gets the right reminder.
    for profile in profiles:
        _guarded("Reminders", lambda db, profile=profile: create_reminders(db, profile))
    _guarded("Discord delivery", deliver_to_discord)


async def run_forever() -> None:
    while True:
        try:
            await asyncio.to_thread(run_tick)
        except Exception:
            logger.exception("Worker run failed")
        await asyncio.sleep(TICK_SECONDS)
