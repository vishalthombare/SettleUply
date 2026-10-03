"""Widen OTP purpose for shared-ledger verification.

Revision ID: d48f391b7a02
Revises: c37e209ad681
"""
from alembic import op
import sqlalchemy as sa

revision = 'd48f391b7a02'
down_revision = 'c37e209ad681'
branch_labels = None
depends_on = None


def upgrade():
    # Updating the enum CHECK alone did not widen the original VARCHAR(14).
    # Use String here so Alembic preserves the existing purpose CHECK constraint.
    op.alter_column('otp_verifications', 'purpose',
                    existing_type=sa.String(14), type_=sa.String(20), existing_nullable=False)


def downgrade():
    # Retain the wider storage: the previous revision still allows the 20-character
    # SHARED_LEDGER_ACCESS value. Shrinking would reject or truncate valid history.
    pass
