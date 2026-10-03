"""Secure ledger shares and share-scoped OTPs.

Revision ID: c37e209ad681
Revises: b19a730d2f41
"""
from alembic import op
import sqlalchemy as sa

revision = 'c37e209ad681'
down_revision = 'b19a730d2f41'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('ledger_shares',
        sa.Column('id', sa.BigInteger(), sa.Identity(always=True), primary_key=True),
        sa.Column('owner_user_id', sa.BigInteger(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('contact_id', sa.BigInteger(), sa.ForeignKey('contacts.id'), nullable=False),
        sa.Column('recipient_email', sa.String(254), nullable=False),
        sa.Column('share_token_hash', sa.String(64), nullable=False, unique=True),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('is_active', sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column('revoked_at', sa.DateTime(timezone=True)),
        sa.Column('last_accessed_at', sa.DateTime(timezone=True)),
        sa.Column('otp_window_at', sa.DateTime(timezone=True)),
        sa.Column('otp_request_count', sa.Integer(), server_default='0', nullable=False),
        sa.Column('delivery_status', sa.String(20), server_default='PENDING', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('created_by', sa.BigInteger(), sa.ForeignKey('users.id')),
        sa.Column('updated_by', sa.BigInteger(), sa.ForeignKey('users.id')),
        sa.Column('created_application_type', sa.Enum('WEB','MOBILE','SYSTEM','UNKNOWN', native_enum=False, create_constraint=True, name='created_application_type'), server_default='UNKNOWN', nullable=False),
        sa.Column('updated_application_type', sa.Enum('WEB','MOBILE','SYSTEM','UNKNOWN', native_enum=False, create_constraint=True, name='updated_application_type'), server_default='UNKNOWN', nullable=False),
    )
    op.create_index('ix_ledger_shares_owner_user_id', 'ledger_shares', ['owner_user_id'])
    op.create_index('ix_ledger_shares_contact_id', 'ledger_shares', ['contact_id'])
    op.add_column('otp_verifications', sa.Column('ledger_share_id', sa.BigInteger(), nullable=True))
    op.create_foreign_key(op.f('fk_otp_verifications_ledger_share_id_ledger_shares'), 'otp_verifications', 'ledger_shares', ['ledger_share_id'], ['id'])
    op.create_index('ix_otp_verifications_ledger_share_id', 'otp_verifications', ['ledger_share_id'])
    op.drop_constraint(op.f('ck_otp_verifications_otppurpose'), 'otp_verifications', type_='check')
    op.create_check_constraint(op.f('ck_otp_verifications_otppurpose'), 'otp_verifications', "purpose IN ('REGISTRATION','PASSWORD_RESET','EMAIL_CHANGE','LOGIN','SHARED_LEDGER_ACCESS')")


def downgrade():
    # Existing share OTP history must be explicitly archived before downgrading.
    op.drop_constraint(op.f('ck_otp_verifications_otppurpose'), 'otp_verifications', type_='check')
    op.create_check_constraint(op.f('ck_otp_verifications_otppurpose'), 'otp_verifications', "purpose IN ('REGISTRATION','PASSWORD_RESET','EMAIL_CHANGE','LOGIN')")
    op.drop_index('ix_otp_verifications_ledger_share_id', 'otp_verifications')
    op.drop_constraint(op.f('fk_otp_verifications_ledger_share_id_ledger_shares'), 'otp_verifications', type_='foreignkey')
    op.drop_column('otp_verifications', 'ledger_share_id')
    op.drop_table('ledger_shares')
