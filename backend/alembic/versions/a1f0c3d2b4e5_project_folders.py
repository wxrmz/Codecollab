from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'a1f0c3d2b4e5'
down_revision: Union[str, Sequence[str], None] = 'c99553b97355'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'project_folders',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('project_id', sa.Integer(), nullable=False),
        sa.Column('path', sa.String(length=500), nullable=False),
        sa.ForeignKeyConstraint(['project_id'], ['projects.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('project_id', 'path'),
    )
    op.create_index(op.f('ix_project_folders_project_id'), 'project_folders', ['project_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_project_folders_project_id'), table_name='project_folders')
    op.drop_table('project_folders')
