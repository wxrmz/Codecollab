from typing import Sequence, Union

from alembic import op

revision: str = 'a9d3e5f71b28'
down_revision: Union[str, Sequence[str], None] = 'f7a2c9d41e10'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_index('ix_org_messages_author_id', 'org_messages', ['author_id'])
    op.create_index('ix_org_messages_reply_to_id', 'org_messages', ['reply_to_id'])
    op.create_index('ix_org_bans_by_id', 'org_bans', ['by_id'])
    op.create_index('ix_org_events_actor_id', 'org_events', ['actor_id'])
    op.create_index('ix_org_events_target_id', 'org_events', ['target_id'])
    op.create_index('ix_comments_author_id', 'comments', ['author_id'])
    op.create_index('ix_file_snapshots_author_id', 'file_snapshots', ['author_id'])
    op.create_index('ix_reviews_author_id', 'reviews', ['author_id'])
    op.create_index('ix_notifications_actor_id', 'notifications', ['actor_id'])
    op.create_index('ix_notifications_project_id', 'notifications', ['project_id'])
    op.create_index('ix_notifications_org_id', 'notifications', ['org_id'])
    op.create_index('ix_chat_messages_author_id', 'chat_messages', ['author_id'])
    op.create_index('ix_activities_actor_id', 'activities', ['actor_id'])
    op.create_index('ix_changesets_author_id', 'changesets', ['author_id'])
    op.create_index('ix_changesets_decided_by_id', 'changesets', ['decided_by_id'])


def downgrade() -> None:
    op.drop_index('ix_changesets_decided_by_id', table_name='changesets')
    op.drop_index('ix_changesets_author_id', table_name='changesets')
    op.drop_index('ix_activities_actor_id', table_name='activities')
    op.drop_index('ix_chat_messages_author_id', table_name='chat_messages')
    op.drop_index('ix_notifications_org_id', table_name='notifications')
    op.drop_index('ix_notifications_project_id', table_name='notifications')
    op.drop_index('ix_notifications_actor_id', table_name='notifications')
    op.drop_index('ix_reviews_author_id', table_name='reviews')
    op.drop_index('ix_file_snapshots_author_id', table_name='file_snapshots')
    op.drop_index('ix_comments_author_id', table_name='comments')
    op.drop_index('ix_org_events_target_id', table_name='org_events')
    op.drop_index('ix_org_events_actor_id', table_name='org_events')
    op.drop_index('ix_org_bans_by_id', table_name='org_bans')
    op.drop_index('ix_org_messages_reply_to_id', table_name='org_messages')
    op.drop_index('ix_org_messages_author_id', table_name='org_messages')
