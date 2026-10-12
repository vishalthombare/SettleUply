"""Contact favourites and invitation cooldown."""
from alembic import op
import sqlalchemy as sa
revision = 'f6a513dc9b24'
down_revision = 'e59a402c8b13'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('contacts', sa.Column('is_favourite', sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column('contacts', sa.Column('last_invited_at', sa.DateTime(timezone=True), nullable=True))


def downgrade():
    op.drop_column('contacts', 'last_invited_at')
    op.drop_column('contacts', 'is_favourite')
