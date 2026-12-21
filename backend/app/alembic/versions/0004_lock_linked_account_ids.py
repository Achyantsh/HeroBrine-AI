"""Only the server may set profiles.discord_id / telegram_id.

The "update own profile" RLS policy let any signed-in user write any
discord_id straight through Supabase's public API, skipping the Discord
OAuth check. Someone could claim another person's Discord ID, and that
person's bot messages would then be saved to the attacker's account.

Browser requests run as the `anon` / `authenticated` roles; the Discord
callback (service role) and the backend (postgres) are not affected.
Unlinking (setting the ID to NULL) stays allowed.

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-20
"""

from typing import Sequence, Union

from alembic import op

revision: str = "0004"
down_revision: Union[str, None] = "0003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        """
        CREATE OR REPLACE FUNCTION public.guard_linked_account_ids()
        RETURNS trigger
        LANGUAGE plpgsql
        AS $$
        BEGIN
            IF current_user IN ('anon', 'authenticated') AND (
                (NEW.discord_id IS NOT NULL AND NEW.discord_id IS DISTINCT FROM
                    CASE WHEN TG_OP = 'UPDATE' THEN OLD.discord_id END)
                OR
                (NEW.telegram_id IS NOT NULL AND NEW.telegram_id IS DISTINCT FROM
                    CASE WHEN TG_OP = 'UPDATE' THEN OLD.telegram_id END)
            ) THEN
                RAISE EXCEPTION 'Linked account IDs can only be set by the server'
                    USING ERRCODE = 'insufficient_privilege';
            END IF;
            RETURN NEW;
        END;
        $$;
        """
    )
    # profiles is created by Supabase, not by these migrations
    op.execute(
        """
        DO $$
        BEGIN
            IF to_regclass('public.profiles') IS NOT NULL THEN
                DROP TRIGGER IF EXISTS guard_linked_account_ids ON public.profiles;
                CREATE TRIGGER guard_linked_account_ids
                    BEFORE INSERT OR UPDATE ON public.profiles
                    FOR EACH ROW EXECUTE FUNCTION public.guard_linked_account_ids();
            END IF;
        END $$;
        """
    )


def downgrade() -> None:
    op.execute(
        """
        DO $$
        BEGIN
            IF to_regclass('public.profiles') IS NOT NULL THEN
                DROP TRIGGER IF EXISTS guard_linked_account_ids ON public.profiles;
            END IF;
        END $$;
        """
    )
    op.execute("DROP FUNCTION IF EXISTS public.guard_linked_account_ids()")
