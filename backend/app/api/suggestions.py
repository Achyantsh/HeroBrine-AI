"""Possible commitments waiting for the user's decision."""

from __future__ import annotations

import hashlib
from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.auth.dependencies import get_user_id
from app.database.session import get_db
from app.models.commitment import Commitment
from app.models.enums import Category, Priority, Source
from app.models.suggestion import CommitmentSuggestion
from app.parsers.pdf_parser import PDFParser
from app.parsers.voice_parser import VoiceParser, audio_mime_type
from app.schemas.commitment import CommitmentResponse
from app.services.ai_ingestion_service import AIIngestionService, reject_oversized
from app.services.profiles import get_profile
from app.services.suggestion_service import MAX_TRANSCRIPT_CHARS, find_commitments, save_suggestion

router = APIRouter(prefix="/suggestions", tags=["Suggestions"])

_TEXT_FILES = (".txt", ".vtt", ".srt", ".md")


class SuggestionResponse(BaseModel):
    id: UUID
    source: str
    source_label: str | None
    source_url: str | None
    excerpt: str | None
    title: str
    description: str | None
    category: str
    priority: str
    deadline: datetime | None
    estimated_duration: int | None
    ai_confidence: float | None
    created_at: datetime

    model_config = {"from_attributes": True}


def _pending(db: Session, user_id: str) -> list[CommitmentSuggestion]:
    return list(
        db.scalars(
            select(CommitmentSuggestion)
            .where(
                CommitmentSuggestion.user_id == user_id, CommitmentSuggestion.status == "pending"
            )
            .order_by(CommitmentSuggestion.created_at.desc())
            .limit(100)
        )
    )


def _decide(db: Session, suggestion_id: UUID, user_id: str, status: str) -> CommitmentSuggestion:
    """Claim a pending suggestion. Atomic, so a double click can't add it twice."""
    suggestion = db.scalar(
        update(CommitmentSuggestion)
        .where(
            CommitmentSuggestion.id == suggestion_id,
            CommitmentSuggestion.user_id == user_id,
            CommitmentSuggestion.status == "pending",
        )
        .values(status=status)
        .returning(CommitmentSuggestion)
    )
    if suggestion is None:
        raise HTTPException(404, "This suggestion was already handled.")
    return suggestion


@router.get("", response_model=list[SuggestionResponse])
def list_suggestions(user_id: str = Depends(get_user_id), db: Session = Depends(get_db)):
    return _pending(db, user_id)


@router.post("/{suggestion_id}/accept", response_model=CommitmentResponse)
def accept(
    suggestion_id: UUID, user_id: str = Depends(get_user_id), db: Session = Depends(get_db)
):
    s = _decide(db, suggestion_id, user_id, "accepted")
    commitment = Commitment(
        user_id=user_id,
        title=s.title,
        description=s.description,
        category=Category(s.category),
        source=Source(s.source),
        priority=Priority(s.priority),
        deadline=s.deadline,
        estimated_duration=s.estimated_duration,
        ai_confidence=s.ai_confidence,
        is_ai_generated=True,
    )
    db.add(commitment)
    db.commit()
    db.refresh(commitment)
    return commitment


@router.post("/{suggestion_id}/dismiss", status_code=204, response_model=None)
def dismiss(
    suggestion_id: UUID, user_id: str = Depends(get_user_id), db: Session = Depends(get_db)
) -> None:
    _decide(db, suggestion_id, user_id, "dismissed")
    db.commit()


@router.post("/scan", response_model=list[SuggestionResponse])
def scan_meeting(
    text: str = Form(""),
    file: UploadFile | None = File(None),
    user_id: str = Depends(get_user_id),
    db: Session = Depends(get_db),
):
    """Find commitments in a meeting transcript (Teams, Meet, Zoom), notes or a recording."""
    label = "Meeting notes"
    try:
        if file is not None and file.filename:
            label = file.filename
            text = _read(file)
        text = text.strip()
        if not text:
            raise ValueError("There's no text to read in there.")
        if len(text) > MAX_TRANSCRIPT_CHARS:
            raise ValueError("That's too long. Split the transcript into parts of about 3 hours.")
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc

    profile = get_profile(db, user_id)
    who = profile.full_name or "the person who shared this; their name is unknown"
    origin = hashlib.sha256(text.encode()).hexdigest()
    for item in find_commitments(db, profile, text, who, "meeting"):
        save_suggestion(db, user_id, item, source="meeting", label=label, origin=origin)
    db.commit()
    return _pending(db, user_id)


def _read(file: UploadFile) -> str:
    reject_oversized(file)
    name = (file.filename or "").lower()
    if name.endswith(_TEXT_FILES):
        return file.file.read().decode("utf-8", errors="replace")
    if name.endswith(".pdf"):
        return PDFParser().extract_text(file.file)
    AIIngestionService._validate_voice_upload(file)
    return VoiceParser().extract_text(file.file, audio_mime_type(file.filename, file.content_type))
