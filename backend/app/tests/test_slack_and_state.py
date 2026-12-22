"""Slack text clean-up, message filtering, and the OAuth state check."""

from __future__ import annotations

import pytest

from app.core.security import decrypt, encrypt, read_state, sign_state
from app.services.slack_service import is_human, readable


def test_slack_markup_becomes_plain_text() -> None:
    text = "<@U1> send <https://x.io/a|the doc> to <#C1|general> &amp; <!here>"
    assert readable(text, {"U1": "Priya"}.get) == "@Priya send the doc to general & @here"


def test_bots_and_join_messages_are_skipped() -> None:
    message = {"type": "message", "user": "U1", "text": "hi"}
    assert is_human(message)
    assert not is_human({**message, "bot_id": "B1"})
    assert not is_human({**message, "subtype": "channel_join"})


def test_state_only_works_for_the_user_who_started() -> None:
    state = sign_state("alice", "slack")
    assert read_state(state, "alice") == "slack"
    with pytest.raises(ValueError, match="another account"):
        read_state(state, "mallory")
    with pytest.raises(ValueError):
        read_state(state[:-2] + "xx", "alice")


def test_tokens_are_not_stored_readable() -> None:
    secret = encrypt("xoxp-123")
    assert "xoxp" not in secret and decrypt(secret) == "xoxp-123"
