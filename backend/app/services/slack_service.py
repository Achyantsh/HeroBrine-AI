"""Reads the Slack conversations a user picked and suggests commitments from them."""

from __future__ import annotations

import logging
import re
import time
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import urlencode
from uuid import uuid4

import httpx
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import decrypt, encrypt
from app.models.integration import Integration
from app.services.integration_errors import IntegrationError, ReconnectNeeded
from app.services.notification_service import Draft, notify
from app.services.profiles import Profile
from app.services.suggestion_service import find_commitments, save_suggestion

logger = logging.getLogger(__name__)

_SCOPES = (
    "channels:read,channels:history,groups:read,groups:history,im:read,im:history,users:read"
)
_FIRST_LOOK = timedelta(days=2)
_CONTEXT_MESSAGES = 10
_MAX_THREADS = 15
_MAX_CHARS = 40_000
MAX_CHANNELS = 10
_REVOKED = {"invalid_auth", "account_inactive", "token_revoked", "token_expired", "not_authed"}


def is_configured() -> bool:
    return bool(settings.SLACK_CLIENT_ID and settings.SLACK_CLIENT_SECRET)


def authorize_url(state: str, redirect_uri: str) -> str:
    # user_scope, not scope: HeroBrine sees only what this user can see, and posts nothing
    return "https://slack.com/oauth/v2/authorize?" + urlencode(
        {
            "client_id": settings.SLACK_CLIENT_ID,
            "user_scope": _SCOPES,
            "redirect_uri": redirect_uri,
            "state": state,
        }
    )


def exchange_code(code: str, redirect_uri: str) -> dict[str, Any]:
    response = httpx.post(
        "https://slack.com/api/oauth.v2.access",
        data={
            "client_id": settings.SLACK_CLIENT_ID,
            "client_secret": settings.SLACK_CLIENT_SECRET,
            "code": code,
            "redirect_uri": redirect_uri,
        },
        timeout=15,
    )
    data = response.json() if response.is_success else {}
    user = data.get("authed_user", {})
    if not data.get("ok") or "access_token" not in user:
        logger.warning("Slack sign-in failed: %s", data.get("error", response.status_code))
        raise IntegrationError("Slack sign-in failed. Please try again.")
    return {
        "access_token": encrypt(user["access_token"]),
        "refresh_token": None,
        "expires_at": None,
        "external_id": user["id"],
        "label": data.get("team", {}).get("name") or "Slack",
    }


class SlackClient:
    def __init__(self, token: str) -> None:
        self.http = httpx.Client(
            base_url="https://slack.com/api",
            headers={"Authorization": f"Bearer {token}"},
            timeout=20,
        )
        self._names: dict[str, str] = {}

    def __enter__(self) -> SlackClient:
        return self

    def __exit__(self, *_: object) -> None:
        self.http.close()

    def call(self, method: str, **params: Any) -> dict[str, Any]:
        for attempt in range(2):
            response = self.http.get(f"/{method}", params=params)
            if response.status_code != 429:
                break
            wait = int(response.headers.get("Retry-After", "60"))
            if attempt or wait > 10:
                raise IntegrationError("Slack is limiting requests. The next scan will pick this up.")
            time.sleep(wait)
        if not response.is_success:
            raise IntegrationError(f"Slack returned an error ({response.status_code}).")
        data = response.json()
        if not data.get("ok"):
            error = data.get("error", "unknown")
            if error in _REVOKED:
                raise ReconnectNeeded("Slack access was removed. Please connect it again.")
            raise IntegrationError(f"Slack refused the request ({error}).")
        return data

    def pages(self, method: str, key: str, max_pages: int = 5, **params: Any) -> list[dict[str, Any]]:
        items: list[dict[str, Any]] = []
        cursor = ""
        for _ in range(max_pages):
            data = self.call(method, **params, **({"cursor": cursor} if cursor else {}))
            items += data.get(key, [])
            cursor = data.get("response_metadata", {}).get("next_cursor", "")
            if not cursor:
                break
        return items

    def name(self, user_id: str) -> str:
        if user_id not in self._names:
            try:
                user = self.call("users.info", user=user_id)["user"]
                profile = user.get("profile", {})
                self._names[user_id] = (
                    profile.get("display_name") or profile.get("real_name") or user.get("name") or user_id
                )
            except ReconnectNeeded:
                raise
            except IntegrationError:
                self._names[user_id] = user_id
        return self._names[user_id]


def open_client(connection: Integration) -> SlackClient:
    return SlackClient(decrypt(connection.access_token))


def list_conversations(connection: Integration) -> list[dict[str, str]]:
    """Channels and direct messages the user can pick from."""
    with open_client(connection) as slack:
        found = slack.pages(
            "users.conversations",
            "channels",
            types="public_channel,private_channel,im",
            exclude_archived="true",
            limit=200,
        )
        people = {
            u["id"]: u.get("profile", {}).get("display_name") or u.get("real_name") or u.get("name", "")
            for u in slack.pages("users.list", "members", limit=200)
            if not u.get("deleted") and not u.get("is_bot") and u["id"] != "USLACKBOT"
        }
    result = []
    for c in found:
        if not c.get("is_im"):
            result.append({"id": c["id"], "name": f"#{c['name']}"})
        elif c.get("user") in people and c["user"] != connection.external_id:
            result.append({"id": c["id"], "name": f"@{people[c['user']]}"})
    return sorted(result, key=lambda c: c["name"].lower())


def is_human(message: dict[str, Any]) -> bool:
    return bool(
        message.get("type") == "message"
        and message.get("user")
        and message.get("text")
        and not message.get("bot_id")
        and message.get("subtype") in (None, "thread_broadcast", "file_share", "me_message")
    )


def readable(text: str, name: Any) -> str:
    """Slack markup to plain text: <@U1> becomes @Priya, <url|label> becomes label."""
    text = re.sub(r"<@([A-Z0-9]+)(?:\|[^>]*)?>", lambda m: f"@{name(m[1])}", text)
    text = re.sub(r"<[#!][^>|]*\|([^>]*)>", r"\1", text)
    text = re.sub(r"<!(\w+)[^>]*>", r"@\1", text)
    text = re.sub(r"<([^>|]+)\|([^>]*)>", r"\2", text)
    text = re.sub(r"<([^>]+)>", r"\1", text)
    text = text.replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&")
    return " ".join(text.split())


def _new_messages(
    slack: SlackClient, channel: str, cursor: float
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], float]:
    """(earlier messages for context, new messages, newest timestamp seen)."""
    # Start before the cursor: that gives context, and catches new replies in older threads.
    oldest = cursor - _FIRST_LOOK.total_seconds()
    history = slack.pages("conversations.history", "messages", channel=channel, oldest=f"{oldest:.6f}", limit=200)
    messages = {m["ts"]: m for m in history}
    threads = [m for m in history if float(m.get("latest_reply", 0)) > cursor]
    # shortcut: replies in threads that started over two days before the last scan are missed,
    # as are threads past the first 15 per scan; switch to Slack's Events API if that matters.
    for parent in threads[:_MAX_THREADS]:
        replies = slack.pages(
            "conversations.replies", "messages", max_pages=1,
            channel=channel, ts=parent["ts"], oldest=f"{cursor:.6f}", limit=100,
        )
        messages.update({m["ts"]: m for m in replies})

    ordered = [messages[ts] for ts in sorted(messages, key=float)]
    newest = max([cursor, *(float(m["ts"]) for m in ordered)])
    human = [m for m in ordered if is_human(m)]
    earlier = [m for m in human if float(m["ts"]) <= cursor][-_CONTEXT_MESSAGES:]
    return earlier, [m for m in human if float(m["ts"]) > cursor], newest


def scan(db: Session, connection: Integration, profile: Profile) -> int:
    """Look for commitments in messages since the last scan. Returns how many are new."""
    now = datetime.now(timezone.utc)
    channels = connection.settings.get("channels", [])
    cursors = dict(connection.settings.get("cursors", {}))
    # Set before the work, so a failing scan waits its turn instead of retrying every run.
    connection.last_synced_at = now
    db.commit()

    lines: list[str] = []
    origins: dict[int, tuple[dict[str, str], str]] = {}  # line number -> (channel, ts)
    size = 0
    with open_client(connection) as slack:

        def line(message: dict[str, Any]) -> str:
            said = datetime.fromtimestamp(float(message["ts"]), profile.zone)
            words = readable(message["text"], slack.name)[:1500]
            return f"{said:%a %d %b %H:%M} {slack.name(message['user'])}: {words}"

        for channel in channels:
            if size > _MAX_CHARS:
                break  # the remaining channels keep their cursors, so the next scan reads them
            cursor = float(cursors.get(channel["id"], (now - _FIRST_LOOK).timestamp()))
            earlier, new, newest = _new_messages(slack, channel["id"], cursor)
            if new:
                lines.append(f"\n{channel['name']}")
                lines += [f"(earlier, context only) {line(m)}" for m in earlier]
            for message in new:
                if size > _MAX_CHARS:
                    break  # stop here; the next scan carries on from the last message read
                number = len(origins) + 1
                origins[number] = (channel, message["ts"])
                lines.append(f"[{number}] {line(message)}")
                size += len(lines[-1])
                newest = float(message["ts"]) if message is not new[-1] else newest
            cursors[channel["id"]] = f"{newest:.6f}"

        created = 0
        if origins:
            me = slack.name(connection.external_id or "")
            found = find_commitments(db, profile, "\n".join(lines), f"{me} (@{me})", "Slack conversation")
            for item in found:
                channel, ts = origins.get(item.line or 0, (None, None))
                url = _permalink(slack, channel["id"], ts) if channel else None
                created += save_suggestion(
                    db,
                    connection.user_id,
                    item,
                    source="slack",
                    label=channel["name"] if channel else connection.label or "Slack",
                    origin=f"{channel['id']}:{ts}" if channel else item.quote,
                    url=url,
                )

    # The user may have changed their channels while the AI was reading.
    db.refresh(connection, ["settings"])
    # Saved together with the suggestions: a failure above rescans the same messages.
    connection.settings = {**connection.settings, "cursors": cursors}
    connection.last_error = None
    db.commit()

    if created and profile.notifications_enabled:
        noun = "commitment" if created == 1 else "commitments"
        notify(
            db,
            profile,
            Draft(
                "suggestions",
                f"{created} possible {noun} found in Slack",
                f"suggestions:{uuid4()}",
                "Check them and add the ones that are yours.",
                link="/suggestions",
            ),
        )
    return created


def _permalink(slack: SlackClient, channel: str, ts: str) -> str | None:
    try:
        return slack.call("chat.getPermalink", channel=channel, message_ts=ts).get("permalink")
    except ReconnectNeeded:
        raise
    except IntegrationError:
        return None


def revoke(connection: Integration) -> None:
    with open_client(connection) as slack:
        slack.call("auth.revoke")
