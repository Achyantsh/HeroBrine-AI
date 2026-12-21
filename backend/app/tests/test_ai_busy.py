"""Gemini overloads must become a clear 503, not a 500, and be retried."""

from __future__ import annotations

import io
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient
from google.genai import errors as genai_errors

from app.ai.retry import AIBusyError, make_genai_client

_OVERLOADED = {"error": {"code": 503, "message": "high demand", "status": "UNAVAILABLE"}}


@pytest.mark.parametrize(
    "error,expected_status",
    [
        (genai_errors.ServerError(503, _OVERLOADED), 503),
        (genai_errors.ClientError(429, {"error": {"code": 429, "message": "quota"}}), 503),
        (AIBusyError("still overloaded"), 503),
        (genai_errors.ClientError(400, {"error": {"code": 400, "message": "bad"}}), 502),
    ],
)
def test_gemini_errors_map_to_clear_status(
    client: TestClient,
    valid_internal_headers: dict[str, str],
    valid_user_id: str,
    override_service: MagicMock,
    error: Exception,
    expected_status: int,
) -> None:
    override_service.ingest_image.side_effect = error
    files = {
        "file": ("photo.png", io.BytesIO(b"img"), "image/png"),
        "user_id": (None, valid_user_id),
    }

    resp = client.post("/internal/discord/image", files=files, headers=valid_internal_headers)

    assert resp.status_code == expected_status
    if expected_status == 503:
        assert "try again" in resp.json()["detail"]


def test_genai_client_retries_overloads() -> None:
    retry = make_genai_client()._api_client._http_options.retry_options
    assert retry.attempts > 1
    assert {429, 503} <= set(retry.http_status_codes)


def test_oversized_upload_is_rejected() -> None:
    from fastapi import UploadFile

    from app.services.ai_ingestion_service import AIIngestionService, MAX_UPLOAD_BYTES

    big = UploadFile(io.BytesIO(b""), filename="talk.mp3", size=MAX_UPLOAD_BYTES + 1)
    with pytest.raises(ValueError, match="too large"):
        AIIngestionService._validate_voice_upload(big)
    with pytest.raises(ValueError, match="too large"):
        AIIngestionService._validate_pdf_upload(
            UploadFile(io.BytesIO(b""), filename="a.pdf", size=MAX_UPLOAD_BYTES + 1)
        )
    with pytest.raises(ValueError, match="too large"):
        AIIngestionService._validate_image_upload(
            UploadFile(io.BytesIO(b""), filename="a.png", size=MAX_UPLOAD_BYTES + 1)
        )
    AIIngestionService._validate_voice_upload(
        UploadFile(io.BytesIO(b""), filename="ok.mp3", size=1024)
    )
