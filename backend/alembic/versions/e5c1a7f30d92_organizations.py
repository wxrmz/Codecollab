from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'e5c1a7f30d92'
down_revision: Union[str, Sequence[str], None] = 'd4a8e61b2c70'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'organizations',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=100), nullable=False),
        sa.Column('description', sa.String(length=300), nullable=False, server_default=''),
        sa.Column('owner_id', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['owner_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_table(
        'org_members',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('org_id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('role', sa.String(length=10), nullable=False),
        sa.Column('joined_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['org_id'], ['organizations.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('org_id', 'user_id'),
    )
    op.create_index(op.f('ix_org_members_org_id'), 'org_members', ['org_id'], unique=False)
    op.create_index(op.f('ix_org_members_user_id'), 'org_members', ['user_id'], unique=False)
    op.add_column('projects', sa.Column('org_id', sa.Integer(), nullable=True))
    op.create_index(op.f('ix_projects_org_id'), 'projects', ['org_id'], unique=False)
    op.create_foreign_key('fk_projects_org_id', 'projects', 'organizations', ['org_id'], ['id'], ondelete='SET NULL')
    op.add_column('project_members', sa.Column('via_org', sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column('project_members', sa.Column('pinned', sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column('project_members', sa.Column('position', sa.Integer(), nullable=False, server_default='0'))


def downgrade() -> None:
    op.drop_column('project_members', 'position')
    op.drop_column('project_members', 'pinned')
    op.drop_column('project_members', 'via_org')
    op.drop_constraint('fk_projects_org_id', 'projects', type_='foreignkey')
    op.drop_index(op.f('ix_projects_org_id'), table_name='projects')
    op.drop_column('projects', 'org_id')
    op.drop_index(op.f('ix_org_members_user_id'), table_name='org_members')
    op.drop_index(op.f('ix_org_members_org_id'), table_name='org_members')
    op.drop_table('org_members')
    op.drop_table('organizations')
