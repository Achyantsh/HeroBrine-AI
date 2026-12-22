"""Notifications, integrations, suggestions, plans and notification settings.

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-22
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0005"
down_revision: Union[str, None] = "0004"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_TABLES = ("notifications", "integrations", "commitment_suggestions", "plans")


def _id() -> sa.Column:
    return sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True)


def _ts(name: str) -> sa.Column:
    return sa.Column(name, sa.DateTime(timezone=True))


def _created() -> sa.Column:
    return sa.Column(
        "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
    )


def upgrade() -> None:
    op.execute("ALTER TYPE commitment_source ADD VALUE IF NOT EXISTS 'slack'")
    op.execute("ALTER TYPE commitment_source ADD VALUE IF NOT EXISTS 'meeting'")

    op.create_table(
        "notifications",
        _id(),
        sa.Column("user_id", sa.String(255), nullable=False),
        sa.Column("type", sa.String(40), nullable=False),
        sa.Column("title", sa.String(300), nullable=False),
        sa.Column("body", sa.String(2000)),
        sa.Column("link", sa.String(300)),
        sa.Column(
            "commitment_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("commitments.id", ondelete="CASCADE"),
        ),
        sa.Column("dedupe_key", sa.String(200), nullable=False),
        sa.Column("discord_status", sa.String(10), nullable=False, server_default="skipped"),
        _ts("read_at"),
        _created(),
        sa.UniqueConstraint("user_id", "dedupe_key", name="uq_notifications_dedupe"),
    )
    op.create_index("ix_notifications_user_created", "notifications", ["user_id", "created_at"])

    op.create_table(
        "integrations",
        _id(),
        sa.Column("user_id", sa.String(255), nullable=False),
        sa.Column("provider", sa.String(20), nullable=False),
        sa.Column("access_token", sa.Text, nullable=False),
        sa.Column("refresh_token", sa.Text),
        _ts("expires_at"),
        sa.Column("external_id", sa.String(100)),
        sa.Column("label", sa.String(255)),
        sa.Column("settings", postgresql.JSONB, nullable=False, server_default="{}"),
        sa.Column("status", sa.String(10), nullable=False, server_default="active"),
        sa.Column("last_error", sa.String(500)),
        _ts("last_synced_at"),
        _created(),
        sa.UniqueConstraint("user_id", "provider", name="uq_integrations_provider"),
    )

    op.create_table(
        "commitment_suggestions",
        _id(),
        sa.Column("user_id", sa.String(255), nullable=False),
        sa.Column("source", sa.String(20), nullable=False),
        sa.Column("source_label", sa.String(255)),
        sa.Column("source_url", sa.String(1000)),
        sa.Column("excerpt", sa.String(500)),
        sa.Column("title", sa.String(255), nullable=False),
        sa.Column("description", sa.String(4000)),
        sa.Column("category", sa.String(20), nullable=False),
        sa.Column("priority", sa.String(20), nullable=False),
        _ts("deadline"),
        sa.Column("estimated_duration", sa.Integer),
        sa.Column("ai_confidence", sa.Float),
        sa.Column("status", sa.String(10), nullable=False, server_default="pending"),
        sa.Column("dedupe_key", sa.String(200), nullable=False),
        _created(),
        sa.UniqueConstraint("user_id", "dedupe_key", name="uq_suggestions_dedupe"),
    )
    op.create_index("ix_suggestions_user_status", "commitment_suggestions", ["user_id", "status"])

    op.create_table(
        "plans",
        sa.Column("user_id", sa.String(255), primary_key=True),
        sa.Column("data", postgresql.JSONB, nullable=False),
        _created(),
    )

    # Supabase serves every public table to browsers. RLS with no policy means
    # only the backend can read these (integrations holds account tokens).
    for table in _TABLES:
        op.execute(f"ALTER TABLE public.{table} ENABLE ROW LEVEL SECURITY")

    # profiles is created by Supabase, not by these migrations
    op.execute(
        """
        DO $$
        BEGIN
            IF to_regclass('public.profiles') IS NOT NULL THEN
                ALTER TABLE public.profiles
                    ADD COLUMN IF NOT EXISTS discord_notifications BOOLEAN NOT NULL DEFAULT true,
                    ADD COLUMN IF NOT EXISTS daily_digest BOOLEAN NOT NULL DEFAULT true,
                    ADD COLUMN IF NOT EXISTS digest_hour SMALLINT NOT NULL DEFAULT 8
                        CHECK (digest_hour BETWEEN 0 AND 23);
            END IF;
        END $$;
        """
    )


def downgrade() -> None:
    # Postgres cannot drop enum values; 'slack' and 'meeting' stay unused.
    for table in _TABLES:
        op.drop_table(table)
    op.execute(
        """
        ALTER TABLE IF EXISTS public.profiles
            DROP COLUMN IF EXISTS discord_notifications,
            DROP COLUMN IF EXISTS daily_digest,
            DROP COLUMN IF EXISTS digest_hour
        """
    )
