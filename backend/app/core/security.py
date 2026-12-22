"""Encryption for stored account tokens, and signed OAuth state."""

from __future__ import annotations

import base64
import hashlib
from datetime import datetime, timedelta, timezone

import jwt
from cryptography.fernet import Fernet

from app.core.config import settings


# shortcut: keys derive from HEROBRINE_INTERNAL_API_KEY, so changing it makes users
# reconnect Google and Slack; give tokens their own key if you need to rotate it.
def _key(purpose: str) -> bytes:
    secret = settings.HEROBRINE_INTERNAL_API_KEY
    if not secret:
        raise RuntimeError("HEROBRINE_INTERNAL_API_KEY is not set")
    return base64.urlsafe_b64encode(hashlib.sha256(f"{purpose}:{secret}".encode()).digest())


def encrypt(value: str) -> str:
    return Fernet(_key("tokens")).encrypt(value.encode()).decode()


def decrypt(value: str) -> str:
    return Fernet(_key("tokens")).decrypt(value.encode()).decode()


def sign_state(user_id: str, provider: str) -> str:
    expires = datetime.now(timezone.utc) + timedelta(minutes=10)
    return jwt.encode(
        {"sub": user_id, "provider": provider, "exp": expires}, _key("state"), algorithm="HS256"
    )


def read_state(state: str, user_id: str) -> str:
    """Return the provider. The state must belong to the signed-in user, so nobody
    can trick someone else into linking their account to the wrong profile."""
    try:
        claims = jwt.decode(
            state, _key("state"), algorithms=["HS256"], options={"require": ["sub", "exp"]}
        )
    except jwt.InvalidTokenError as exc:
        raise ValueError("This connection link expired. Please try again.") from exc
    if claims["sub"] != user_id:
        raise ValueError("This connection was started from another account.")
    return claims["provider"]
