from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'f7a2c9d41e10'
down_revision: Union[str, Sequence[str], None] = 'e5c1a7f30d92'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _avatar_columns(table: str) -> None:
    op.add_column(table, sa.Column('avatar', sa.LargeBinary(), nullable=True))
    op.add_column(table, sa.Column('avatar_type', sa.String(length=20), nullable=True))
    op.add_column(table, sa.Column('avatar_version', sa.Integer(), nullable=False, server_default='0'))


def upgrade() -> None:
    _avatar_columns('users')
    _avatar_columns('organizations')
    op.add_column('users', sa.Column('bio', sa.String(length=300), nullable=False, server_default=''))
    op.add_column('org_members', sa.Column('muted_until', sa.DateTime(), nullable=True))

    op.alter_column('notifications', 'project_id', existing_type=sa.Integer(), nullable=True)
    op.add_column('notifications', sa.Column('org_id', sa.Integer(), nullable=True))
    op.create_foreign_key('fk_notifications_org_id', 'notifications', 'organizations', ['org_id'], ['id'],
                          ondelete='CASCADE')

    op.create_table(
        'org_messages',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('org_id', sa.Integer(), nullable=False),
        sa.Column('author_id', sa.Integer(), nullable=False),
        sa.Column('text', sa.Text(), nullable=False),
        sa.Column('reply_to_id', sa.Integer(), nullable=True),
        sa.Column('edited_at', sa.DateTime(), nullable=True),
        sa.Column('deleted', sa.Boolean(), nullable=False, server_default='0'),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['org_id'], ['organizations.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['author_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['reply_to_id'], ['org_messages.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_org_messages_org_id'), 'org_messages', ['org_id'], unique=False)
    op.create_table(
        'org_reactions',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('message_id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('emoji', sa.String(length=16), nullable=False),
        sa.ForeignKeyConstraint(['message_id'], ['org_messages.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('message_id', 'user_id', 'emoji'),
    )
    op.create_index(op.f('ix_org_reactions_message_id'), 'org_reactions', ['message_id'], unique=False)
    op.create_table(
        'org_bans',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('org_id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('by_id', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['org_id'], ['organizations.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['by_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('org_id', 'user_id'),
    )
    op.create_index(op.f('ix_org_bans_org_id'), 'org_bans', ['org_id'], unique=False)
    op.create_table(
        'org_events',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('org_id', sa.Integer(), nullable=False),
        sa.Column('actor_id', sa.Integer(), nullable=False),
        sa.Column('target_id', sa.Integer(), nullable=True),
        sa.Column('kind', sa.String(length=30), nullable=False),
        sa.Column('detail', sa.String(length=200), nullable=False, server_default=''),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['org_id'], ['organizations.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['actor_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['target_id'], ['users.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_org_events_org_id'), 'org_events', ['org_id'], unique=False)


def downgrade() -> None:
    for t in ('org_events', 'org_bans', 'org_reactions', 'org_messages'):
        op.drop_table(t)
    op.drop_constraint('fk_notifications_org_id', 'notifications', type_='foreignkey')
    op.drop_column('notifications', 'org_id')
    op.execute("DELETE FROM notifications WHERE project_id IS NULL")
    op.alter_column('notifications', 'project_id', existing_type=sa.Integer(), nullable=False)
    op.drop_column('org_members', 'muted_until')
    op.drop_column('users', 'bio')
    for t in ('organizations', 'users'):
        for c in ('avatar_version', 'avatar_type', 'avatar'):
            op.drop_column(t, c)
