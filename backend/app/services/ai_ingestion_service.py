"""AI ingestion service.

This module orchestrates text, PDF, image, and voice ingestion into
persisted commitments.
"""

from __future__ import annotations

from fastapi import Depends, UploadFile
from sqlalchemy import text as sql_text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.ai.extractor import CommitmentExtractor
from app.ai.gemini_client import GeminiClient
from app.ai.gemini_client import get_gemini_client
from app.ai.mapper import to_commitments
from app.parsers.image_parser import ImageParser
from app.parsers.pdf_parser import PDFParser
from app.parsers.voice_parser import VoiceParser, audio_mime_type
from app.models.enums import Source
from app.schemas.ai import AICommitment
from app.schemas.ai import AIExtractResponse
from app.schemas.commitment import CommitmentResponse
from app.services.commitment_service import CommitmentService
from app.services.commitment_service import get_commitment_service
from app.services.gemini_vision_service import GeminiVisionService
from app.database.session import get_db


def get_pdf_parser() -> PDFParser:
    """Provide a PDF parser through dependency injection."""

    return PDFParser()


def get_image_parser() -> ImageParser:
    """Provide an image parser through dependency injection."""

    return ImageParser()


def get_gemini_vision_service() -> GeminiVisionService:
    """Provide the Gemini Vision service through dependency injection."""

    return GeminiVisionService()


def get_voice_parser() -> VoiceParser:
    """Provide a voice parser through dependency injection."""

    return VoiceParser()


def get_commitment_extractor(
    client: GeminiClient = Depends(get_gemini_client),
) -> CommitmentExtractor:
    """Provide a commitment extractor through dependency injection."""

    return CommitmentExtractor(client)


class AIIngestionService:
    """Orchestrate AI extraction and persistence for multiple input types."""

    def __init__(
        self,
        pdf_parser: PDFParser,
        image_parser: ImageParser,
        voice_parser: VoiceParser,
        extractor: CommitmentExtractor,
        vision_service: GeminiVisionService,
        commitment_service: CommitmentService,
        db: Session,
    ) -> None:
        """Initialize parser, AI, and persistence dependencies."""

        self.pdf_parser = pdf_parser
        self.image_parser = image_parser
        self.voice_parser = voice_parser
        self.extractor = extractor
        self.vision_service = vision_service
        self.commitment_service = commitment_service
        self.db = db

    def extract_text(
        self,
        text: str,
        user_id: str,
    ) -> AIExtractResponse:
        """Extract commitments from plain text without persisting them."""

        return self.extractor.extract(
            text,
            user_timezone=self._get_user_timezone(user_id),
        )

    def ingest_text(
        self,
        text: str,
        user_id: str,
        source: Source = Source.TEXT,
    ) -> list[CommitmentResponse]:
        """Extract and persist commitments from text."""

        extracted = self.extractor.extract(
            text,
            user_timezone=self._get_user_timezone(user_id),
        )

        return self._persist_extracted_commitments(
            extracted.commitments,
            user_id,
            source,
        )

    def ingest_pdf(
        self,
        file: UploadFile,
        user_id: str,
        source: Source = Source.PDF,
    ) -> list[CommitmentResponse]:
        """Extract and persist commitments from a PDF."""

        self._validate_pdf_upload(file)

        text = self.pdf_parser.extract_text(file.file)

        return self.ingest_text(text, user_id, source)

    def ingest_image(
        self,
        file: UploadFile,
        user_id: str,
        source: Source = Source.IMAGE,
    ) -> list[CommitmentResponse]:
        """Extract and persist commitments directly from an image."""

        self._validate_image_upload(file)

        parsed_image = self.image_parser.parse(
            file=file.file,
            content_type=file.content_type,
        )

        extraction = self.vision_service.extract_commitments(
            parsed_image,
            user_timezone=self._get_user_timezone(user_id),
        )

        ai_commitments = [
            AICommitment.model_validate(
                commitment.model_dump()
            )
            for commitment in extraction.commitments
        ]

        return self._persist_extracted_commitments(
            ai_commitments,
            user_id,
            source,
        )

    def ingest_voice(
        self,
        file: UploadFile,
        user_id: str,
        source: Source = Source.VOICE,
    ) -> list[CommitmentResponse]:
        """Extract and persist commitments from audio."""

        self._validate_voice_upload(file)

        text = self.voice_parser.extract_text(
            file.file,
            audio_mime_type(file.filename, file.content_type),
        )

        return self.ingest_text(text, user_id, source)

    def _persist_extracted_commitments(
        self,
        commitments: list[AICommitment],
        user_id: str,
        source: Source,
    ) -> list[CommitmentResponse]:
        """Convert AI results and persist them for the given user."""

        domain_commitments = to_commitments(commitments)
        for commitment in domain_commitments:
            commitment.source = source

        return self.commitment_service.create_many_commitments(
            domain_commitments,
            user_id,
        )

    def _get_user_timezone(self, user_id: str) -> str:
        """Return the user's IANA timezone from the profiles table."""

        # shortcut: profiles lives in Supabase, not always in this DB; falls back
        # to UTC when the table is missing. Upgrade to a Supabase REST lookup.
        try:
            with self.db.begin_nested():
                timezone_name = self.db.execute(
                    sql_text(
                        "SELECT timezone FROM public.profiles "
                        "WHERE id = :user_id"
                    ),
                    {"user_id": user_id},
                ).scalar_one_or_none()
        except SQLAlchemyError:
            return "UTC"

        if isinstance(timezone_name, str) and timezone_name.strip():
            return timezone_name.strip()

        return "UTC"

    @staticmethod
    def _validate_pdf_upload(file: UploadFile) -> None:
        """Validate that the uploaded file is a PDF."""

        _reject_oversized(file)

        allowed_types = {
            "application/pdf",
            "application/x-pdf",
        }

        filename = (file.filename or "").lower()

        if (
            file.content_type not in allowed_types
            and not filename.endswith(".pdf")
        ):
            raise ValueError("Invalid PDF file.")

    @staticmethod
    def _validate_image_upload(file: UploadFile) -> None:
        """Validate that the uploaded file is a supported image."""

        _reject_oversized(file)

        allowed_extensions = {
            ".png",
            ".jpg",
            ".jpeg",
            ".webp",
        }

        allowed_content_types = {
            "image/png",
            "image/jpeg",
            "image/webp",
        }

        filename = (file.filename or "").lower()
        content_type = (file.content_type or "").lower()

        has_valid_extension = any(
            filename.endswith(extension)
            for extension in allowed_extensions
        )

        if (
            not has_valid_extension
            and content_type not in allowed_content_types
        ):
            raise ValueError(
                "Invalid image. Use PNG, JPEG, or WebP."
            )

    @staticmethod
    def _validate_voice_upload(file: UploadFile) -> None:
        """Validate that the uploaded file is audio."""

        _reject_oversized(file)

        allowed_extensions = {
            ".mp3",
            ".wav",
            ".m4a",
            ".ogg",
            ".flac",
        }

        filename = (file.filename or "").lower()

        if any(
            filename.endswith(extension)
            for extension in allowed_extensions
        ):
            return

        content_type = file.content_type or ""

        if content_type.startswith("audio/"):
            return

        raise ValueError("Invalid audio file.")


# Gemini takes inline files up to ~20 MB per request; larger ones would fail there anyway.
MAX_UPLOAD_BYTES = 20 * 1024 * 1024


def _reject_oversized(file: UploadFile) -> None:
    if file.size is not None and file.size > MAX_UPLOAD_BYTES:
        raise ValueError("File is too large. The limit is 20 MB.")


def get_ai_ingestion_service(
    pdf_parser: PDFParser = Depends(get_pdf_parser),
    image_parser: ImageParser = Depends(get_image_parser),
    voice_parser: VoiceParser = Depends(get_voice_parser),
    extractor: CommitmentExtractor = Depends(
        get_commitment_extractor
    ),
    vision_service: GeminiVisionService = Depends(
        get_gemini_vision_service
    ),
    commitment_service: CommitmentService = Depends(
        get_commitment_service
    ),
    db: Session = Depends(get_db),
) -> AIIngestionService:
    """Provide the unified ingestion service through dependency injection."""

    return AIIngestionService(
        pdf_parser=pdf_parser,
        image_parser=image_parser,
        voice_parser=voice_parser,
        extractor=extractor,
        vision_service=vision_service,
        commitment_service=commitment_service,
        db=db,
    )