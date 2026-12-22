"""Gemini calls that return a validated Pydantic object."""

from __future__ import annotations

from typing import TypeVar

import httpx
from google.genai import types
from pydantic import BaseModel, ValidationError

from app.ai.retry import AIBusyError, make_genai_client
from app.core.config import settings

T = TypeVar("T", bound=BaseModel)


def generate_structured(prompt: str, schema: type[T]) -> T:
    # 3 x 45 s stays inside the frontend's 180 s request timeout
    client = make_genai_client(timeout_seconds=45, attempts=3)
    try:
        response = client.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=prompt,
            config=types.GenerateContentConfig(
                temperature=0.2,
                response_mime_type="application/json",
                response_schema=schema,
            ),
        )
    except httpx.TimeoutException as exc:
        raise AIBusyError("Gemini timed out") from exc
    try:
        return schema.model_validate_json(response.text or "")
    except ValidationError as exc:
        # cut off or malformed output: the same request usually works on a retry
        raise AIBusyError("Gemini returned an unusable answer") from exc
