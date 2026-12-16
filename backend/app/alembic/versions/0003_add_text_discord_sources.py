"""Add 'text' and 'discord' to the commitment_source enum.

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-16
"""

from typing import Sequence, Union

from alembic import op

revision: str = "0003"
down_revision: Union[str, None] = "0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TYPE commitment_source ADD VALUE IF NOT EXISTS 'text'")
    op.execute("ALTER TYPE commitment_source ADD VALUE IF NOT EXISTS 'discord'")


def downgrade() -> None:
    # Postgres cannot drop enum values; they stay harmlessly unused.
    pass
