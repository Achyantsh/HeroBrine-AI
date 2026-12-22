"""Retry settings for Gemini calls.

Gemini returns 503 ("high demand") and 429 in short spikes; a few retries
with backoff turn most of those into a success instead of a failed upload.
"""

from __future__ import annotations

from functools import lru_cache

from google import genai
from google.api_core import exceptions as core_exceptions
from google.api_core import retry as core_retry
from google.genai import types

from app.core.config import settings

# Retries wait about 2, 4, 8 s: ~15 s worst case, well inside the bot's
# 120 s and the frontend's 180 s request timeouts.
_ATTEMPTS = 4
_INITIAL_DELAY = 2.0
_MAX_DELAY = 10.0

# Overloaded or rate-limited: worth retrying, and reported to users as "busy".
BUSY_STATUS_CODES = (429, 503)


# Building a client loads TLS certificates, which can take seconds, so share it.
@lru_cache
def make_genai_client(
    timeout_seconds: int | None = None, attempts: int = _ATTEMPTS
) -> genai.Client:
    """google-genai client that retries Gemini overload errors."""

    return genai.Client(
        api_key=settings.GEMINI_API_KEY.strip(),
        http_options=types.HttpOptions(
            timeout=timeout_seconds * 1000 if timeout_seconds else None,
            retry_options=types.HttpRetryOptions(
                attempts=attempts,
                initial_delay=_INITIAL_DELAY,
                max_delay=_MAX_DELAY,
                http_status_codes=[*BUSY_STATUS_CODES, 500, 502, 504],
            )
        ),
    )


class AIBusyError(RuntimeError):
    """Gemini stayed overloaded through every retry."""


# Same policy for the older google-generativeai SDK used for text extraction.
LEGACY_RETRY = core_retry.Retry(
    predicate=core_retry.if_exception_type(
        core_exceptions.ServiceUnavailable,
        core_exceptions.TooManyRequests,
        core_exceptions.InternalServerError,
    ),
    initial=_INITIAL_DELAY,
    maximum=_MAX_DELAY,
    multiplier=2.0,
    timeout=30.0,
)
