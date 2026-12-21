from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'b7e2d9c41f03'
down_revision: Union[str, Sequence[str], None] = 'a1f0c3d2b4e5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('users', sa.Column('token_version', sa.Integer(), nullable=False, server_default='0'))


def downgrade() -> None:
    op.drop_column('users', 'token_version')
