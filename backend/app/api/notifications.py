"""In-app notification routes."""

from __future__ import annotations

from datetime import datetime
from uuid import UUID, uuid4

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth.dependencies import get_user_id
from app.core.config import settings
from app.database.session import get_db
from app.models.notification import Notification
from app.services.notification_service import DiscordError, mark_read, send_discord_dm
from app.services.profiles import get_profile

router = APIRouter(prefix="/notifications", tags=["Notifications"])


class NotificationResponse(BaseModel):
    id: UUID
    type: str
    title: str
    body: str | None
    link: str | None
    read_at: datetime | None
    created_at: datetime

    model_config = {"from_attributes": True}


class NotificationList(BaseModel):
    items: list[NotificationResponse]
    unread: int


@router.get("", response_model=NotificationList)
def list_notifications(user_id: str = Depends(get_user_id), db: Session = Depends(get_db)):
    mine = Notification.user_id == user_id
    return {
        "items": db.scalars(
            select(Notification).where(mine).order_by(Notification.created_at.desc()).limit(30)
        ).all(),
        "unread": db.scalar(
            select(func.count()).select_from(Notification).where(mine, Notification.read_at.is_(None))
        ),
    }


@router.post("/read", status_code=204, response_model=None)
def read_all(user_id: str = Depends(get_user_id), db: Session = Depends(get_db)) -> None:
    mark_read(db, user_id)


@router.post("/test", status_code=204, response_model=None)
def send_test(user_id: str = Depends(get_user_id), db: Session = Depends(get_db)) -> None:
    """Send a Discord DM right now, so the user can see whether delivery works."""
    if not settings.DISCORD_BOT_TOKEN:
        raise HTTPException(503, "Discord messages aren't set up on this server yet.")
    discord_id = get_profile(db, user_id).discord_id
    if not discord_id:
        raise HTTPException(400, "Connect Discord on your Profile page first.")

    note = Notification(
        user_id=user_id,
        type="test",
        title="Discord notifications are working",
        body="Reminders and your daily summary will arrive here.",
        link="/settings",
        dedupe_key=f"test:{uuid4()}",
        discord_status="sent",
    )
    try:
        send_discord_dm(discord_id, note)
    except DiscordError as exc:
        raise HTTPException(
            400,
            "Discord wouldn't deliver it. Join a server the bot is in and allow direct messages there.",
        ) from exc
    except httpx.HTTPError as exc:
        raise HTTPException(503, "Discord isn't responding. Please try again in a minute.") from exc
    db.add(note)
    db.commit()
