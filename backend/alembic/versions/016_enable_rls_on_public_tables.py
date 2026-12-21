"""Enable Row-Level Security on all public schema tables for Supabase PostgREST hardening

Revision ID: 016_enable_rls_on_public_tables
Revises: 015_approval_requests
Create Date: 2026-12-21 00:00:00.000000

MetaRadar connects directly via SQLAlchemy/asyncpg as the database owner role
and does not expose tables via Supabase's PostgREST API (anon/authenticated).
Enabling RLS without permissive anon/authenticated policies blocks all public
PostgREST access (resolving Supabase's `rls_disabled_in_public` and
`sensitive_columns_exposed` alerts) while leaving backend queries unaffected.
"""
from alembic import op


revision = '016_enable_rls_on_public_tables'
down_revision = '015_approval_requests'
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
        DO $$
        DECLARE
            rec RECORD;
        BEGIN
            FOR rec IN
                SELECT tablename
                FROM pg_tables
                WHERE schemaname = 'public'
            LOOP
                EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', rec.tablename);
            END LOOP;
        END
        $$;
    """)


def downgrade():
    op.execute("""
        DO $$
        DECLARE
            rec RECORD;
        BEGIN
            FOR rec IN
                SELECT tablename
                FROM pg_tables
                WHERE schemaname = 'public'
            LOOP
                EXECUTE format('ALTER TABLE public.%I DISABLE ROW LEVEL SECURITY;', rec.tablename);
            END LOOP;
        END
        $$;
    """)
