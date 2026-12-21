from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'd4a8e61b2c70'
down_revision: Union[str, Sequence[str], None] = 'b7e2d9c41f03'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('projects', sa.Column('share_token', sa.String(length=64), nullable=True))
    op.create_index(op.f('ix_projects_share_token'), 'projects', ['share_token'], unique=True)

    op.create_table(
        'changesets',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('project_id', sa.Integer(), sa.ForeignKey('projects.id', ondelete='CASCADE'), nullable=False),
        sa.Column('author_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('title', sa.String(length=200), nullable=False),
        sa.Column('description', sa.Text(), nullable=False),
        sa.Column('status', sa.String(length=10), nullable=False),
        sa.Column('decided_by_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='SET NULL'), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.Column('decided_at', sa.DateTime(), nullable=True),
    )
    op.create_index(op.f('ix_changesets_project_id'), 'changesets', ['project_id'])
    op.create_table(
        'changeset_files',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('changeset_id', sa.Integer(), sa.ForeignKey('changesets.id', ondelete='CASCADE'), nullable=False),
        sa.Column('path', sa.String(length=500), nullable=False),
        sa.Column('action', sa.String(length=10), nullable=False),
        sa.Column('base_content', sa.Text(), nullable=False),
        sa.Column('new_content', sa.Text(), nullable=False),
    )
    op.create_index(op.f('ix_changeset_files_changeset_id'), 'changeset_files', ['changeset_id'])
    op.create_table(
        'notifications',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('actor_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('project_id', sa.Integer(), sa.ForeignKey('projects.id', ondelete='CASCADE'), nullable=False),
        sa.Column('kind', sa.String(length=30), nullable=False),
        sa.Column('text', sa.String(length=300), nullable=False),
        sa.Column('file_id', sa.Integer(), sa.ForeignKey('files.id', ondelete='SET NULL'), nullable=True),
        sa.Column('line', sa.Integer(), nullable=True),
        sa.Column('change_id', sa.Integer(), sa.ForeignKey('changesets.id', ondelete='SET NULL'), nullable=True),
        sa.Column('read', sa.Boolean(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=True),
    )
    op.create_index(op.f('ix_notifications_user_id'), 'notifications', ['user_id'])
    op.create_table(
        'chat_messages',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('project_id', sa.Integer(), sa.ForeignKey('projects.id', ondelete='CASCADE'), nullable=False),
        sa.Column('author_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('text', sa.Text(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=True),
    )
    op.create_index(op.f('ix_chat_messages_project_id'), 'chat_messages', ['project_id'])
    op.create_table(
        'activities',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('project_id', sa.Integer(), sa.ForeignKey('projects.id', ondelete='CASCADE'), nullable=False),
        sa.Column('actor_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('kind', sa.String(length=30), nullable=False),
        sa.Column('summary', sa.String(length=500), nullable=False),
        sa.Column('file_id', sa.Integer(), sa.ForeignKey('files.id', ondelete='SET NULL'), nullable=True),
        sa.Column('change_id', sa.Integer(), sa.ForeignKey('changesets.id', ondelete='SET NULL'), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
    )
    op.create_index(op.f('ix_activities_project_id'), 'activities', ['project_id'])


def downgrade() -> None:
    for t in ('activities', 'chat_messages', 'notifications', 'changeset_files', 'changesets'):
        op.drop_table(t)
    op.drop_index(op.f('ix_projects_share_token'), table_name='projects')
    op.drop_column('projects', 'share_token')
