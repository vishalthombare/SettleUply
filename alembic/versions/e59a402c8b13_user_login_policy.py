"""Add per-user login OTP policy, enabled for existing accounts."""
from alembic import op
import sqlalchemy as sa

revision = 'e59a402c8b13'
down_revision = 'd48f391b7a02'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('users', sa.Column('login_otp_required', sa.Boolean(), server_default=sa.true(), nullable=False))


def downgrade():
    op.drop_column('users', 'login_otp_required')
