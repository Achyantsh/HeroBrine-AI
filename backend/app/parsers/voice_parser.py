"""Voice transcription utilities.

Speech-to-text runs on Gemini instead of a local Whisper model, so the
backend fits in a 512 MB container (Whisper alone needed ~270 MB).
"""

from __future__ import annotations

import mimetypes
from typing import BinaryIO

from google import genai
from google.genai import types

from app.core.config import settings

# Extensions Gemini accepts but mimetypes may not know (or maps oddly).
_AUDIO_MIME_BY_EXTENSION = {
    ".mp3": "audio/mp3",
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
    ".ogg": "audio/ogg",
    ".flac": "audio/flac",
}

_TRANSCRIBE_PROMPT = (
    "Transcribe the speech in this audio word for word, in its original "
    "language. Return only the transcript. If there is no speech, return "
    "an empty response."
)


def audio_mime_type(filename: str | None, content_type: str | None) -> str:
    """Pick the MIME type to send to Gemini for an uploaded audio file."""

    if content_type and content_type.startswith("audio/"):
        return content_type

    name = (filename or "").lower()
    for extension, mime_type in _AUDIO_MIME_BY_EXTENSION.items():
        if name.endswith(extension):
            return mime_type

    return mimetypes.guess_type(name)[0] or "audio/mpeg"


class VoiceParser:
    """Extract plain text from audio files using Gemini."""

    def __init__(self) -> None:
        self.client = genai.Client(api_key=settings.GEMINI_API_KEY.strip())

    def extract_text(self, file: BinaryIO, mime_type: str) -> str:
        """Transcribe speech from an uploaded audio stream.

        Raises:
            ValueError: If no speech is detected in the audio.
        """

        if hasattr(file, "seek"):
            file.seek(0)

        response = self.client.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=[
                types.Part.from_bytes(data=file.read(), mime_type=mime_type),
                _TRANSCRIBE_PROMPT,
            ],
            config=types.GenerateContentConfig(temperature=0),
        )

        text = (response.text or "").strip()
        if not text:
            raise ValueError("No speech detected in audio.")

        return text
