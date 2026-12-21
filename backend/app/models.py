from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, Integer, LargeBinary, String, DateTime, ForeignKey, Text, UniqueConstraint
from sqlalchemy.orm import deferred, relationship
from .database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(50), unique=True, nullable=False, index=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    token_version = Column(Integer, nullable=False, default=0, server_default="0")
    created_at = Column(DateTime, default=utcnow)
    bio = Column(String(300), nullable=False, default="", server_default="")
    avatar = deferred(Column(LargeBinary, nullable=True))
    avatar_type = Column(String(20), nullable=True)
    avatar_version = Column(Integer, nullable=False, default=0, server_default="0")


class Project(Base):
    __tablename__ = "projects"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False)
    created_at = Column(DateTime, default=utcnow)
    owner_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    share_token = Column(String(64), nullable=True, unique=True, index=True)
    org_id = Column(Integer, ForeignKey("organizations.id", ondelete="SET NULL"), nullable=True, index=True)

    owner = relationship("User")
    org = relationship("Organization")
    files = relationship("File", back_populates="project", cascade="all, delete-orphan")
    members = relationship("ProjectMember", back_populates="project", cascade="all, delete-orphan")
    reviews = relationship("Review", back_populates="project", cascade="all, delete-orphan")
    folders = relationship("ProjectFolder", cascade="all, delete-orphan")


class ProjectFolder(Base):
    __tablename__ = "project_folders"
    __table_args__ = (UniqueConstraint("project_id", "path"),)

    id = Column(Integer, primary_key=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    path = Column(String(500), nullable=False)


class ProjectMember(Base):
    __tablename__ = "project_members"
    __table_args__ = (UniqueConstraint("project_id", "user_id"),)

    id = Column(Integer, primary_key=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String(20), nullable=False)
    via_org = Column(Boolean, nullable=False, default=False, server_default="0")
    pinned = Column(Boolean, nullable=False, default=False, server_default="0")
    position = Column(Integer, nullable=False, default=0, server_default="0")

    project = relationship("Project", back_populates="members")
    user = relationship("User")


class Organization(Base):
    __tablename__ = "organizations"

    id = Column(Integer, primary_key=True)
    name = Column(String(100), nullable=False)
    description = Column(String(300), nullable=False, default="", server_default="")
    owner_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime, default=utcnow)
    avatar = deferred(Column(LargeBinary, nullable=True))
    avatar_type = Column(String(20), nullable=True)
    avatar_version = Column(Integer, nullable=False, default=0, server_default="0")

    members = relationship("OrgMember", back_populates="org", cascade="all, delete-orphan")


class OrgMember(Base):
    __tablename__ = "org_members"
    __table_args__ = (UniqueConstraint("org_id", "user_id"),)

    id = Column(Integer, primary_key=True)
    org_id = Column(Integer, ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String(10), nullable=False)
    joined_at = Column(DateTime, default=utcnow)
    muted_until = Column(DateTime, nullable=True)

    org = relationship("Organization", back_populates="members")
    user = relationship("User")


class OrgMessage(Base):
    __tablename__ = "org_messages"

    id = Column(Integer, primary_key=True)
    org_id = Column(Integer, ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    author_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    text = Column(Text, nullable=False, default="")
    reply_to_id = Column(Integer, ForeignKey("org_messages.id", ondelete="SET NULL"), nullable=True, index=True)
    edited_at = Column(DateTime, nullable=True)
    deleted = Column(Boolean, nullable=False, default=False, server_default="0")
    created_at = Column(DateTime, default=utcnow)

    author = relationship("User")
    reply_to = relationship("OrgMessage", remote_side=[id])
    reactions = relationship("OrgReaction", cascade="all, delete-orphan", order_by="OrgReaction.id")


class OrgReaction(Base):
    __tablename__ = "org_reactions"
    __table_args__ = (UniqueConstraint("message_id", "user_id", "emoji"),)

    id = Column(Integer, primary_key=True)
    message_id = Column(Integer, ForeignKey("org_messages.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    emoji = Column(String(16), nullable=False)


class OrgBan(Base):
    __tablename__ = "org_bans"
    __table_args__ = (UniqueConstraint("org_id", "user_id"),)

    id = Column(Integer, primary_key=True)
    org_id = Column(Integer, ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    by_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    created_at = Column(DateTime, default=utcnow)

    user = relationship("User", foreign_keys=[user_id])
    by = relationship("User", foreign_keys=[by_id])


class OrgEvent(Base):
    __tablename__ = "org_events"

    id = Column(Integer, primary_key=True)
    org_id = Column(Integer, ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    actor_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    target_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    kind = Column(String(30), nullable=False)
    detail = Column(String(200), nullable=False, default="")
    created_at = Column(DateTime, default=utcnow)

    actor = relationship("User", foreign_keys=[actor_id])
    target = relationship("User", foreign_keys=[target_id])


class File(Base):
    __tablename__ = "files"
    __table_args__ = (UniqueConstraint("project_id", "name"),)

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(500), nullable=False)
    content = Column(Text, nullable=False, default="")

    project = relationship("Project", back_populates="files")
    comments = relationship("Comment", back_populates="file", cascade="all, delete-orphan")
    analysis_results = relationship("AnalysisResult", back_populates="file", cascade="all, delete-orphan")
    snapshots = relationship("FileSnapshot", back_populates="file", cascade="all, delete-orphan")


class Comment(Base):
    __tablename__ = "comments"

    id = Column(Integer, primary_key=True, index=True)
    file_id = Column(Integer, ForeignKey("files.id", ondelete="CASCADE"), nullable=False, index=True)
    author_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    parent_id = Column(Integer, ForeignKey("comments.id", ondelete="CASCADE"), nullable=True)
    line_number = Column(Integer, nullable=False)
    text = Column(Text, nullable=False)
    suggestion = Column(Text, nullable=True)
    resolved = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, default=utcnow)
    updated_at = Column(DateTime, default=lambda ctx: ctx.get_current_parameters()["created_at"], onupdate=utcnow)

    file = relationship("File", back_populates="comments")
    author = relationship("User")
    replies = relationship("Comment", cascade="all, delete-orphan")


class AnalysisResult(Base):
    __tablename__ = "analysis_results"

    id = Column(Integer, primary_key=True, index=True)
    file_id = Column(Integer, ForeignKey("files.id", ondelete="CASCADE"), nullable=False, index=True)
    line_number = Column(Integer, nullable=False)
    column = Column(Integer, nullable=True)
    issue_type = Column(String(100), nullable=False)
    severity = Column(String(10), nullable=False, default="warning")
    message = Column(Text, nullable=False)

    file = relationship("File", back_populates="analysis_results")


class FileSnapshot(Base):
    __tablename__ = "file_snapshots"

    id = Column(Integer, primary_key=True)
    file_id = Column(Integer, ForeignKey("files.id", ondelete="CASCADE"), nullable=False, index=True)
    author_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    message = Column(String(500), nullable=False, default="")
    content = Column(Text, nullable=False)
    created_at = Column(DateTime, default=utcnow)

    file = relationship("File", back_populates="snapshots")
    author = relationship("User")


class Review(Base):
    __tablename__ = "reviews"

    id = Column(Integer, primary_key=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    author_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    status = Column(String(30), nullable=False)
    body = Column(Text, nullable=False, default="")
    created_at = Column(DateTime, default=utcnow)

    project = relationship("Project", back_populates="reviews")
    author = relationship("User")


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    actor_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=True, index=True)
    org_id = Column(Integer, ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True, index=True)
    kind = Column(String(30), nullable=False)
    text = Column(String(300), nullable=False, default="")
    file_id = Column(Integer, ForeignKey("files.id", ondelete="SET NULL"), nullable=True)
    line = Column(Integer, nullable=True)
    change_id = Column(Integer, ForeignKey("changesets.id", ondelete="SET NULL"), nullable=True)
    read = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, default=utcnow)

    actor = relationship("User", foreign_keys=[actor_id])
    project = relationship("Project")
    org = relationship("Organization")
    file = relationship("File")


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id = Column(Integer, primary_key=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    author_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    text = Column(Text, nullable=False)
    created_at = Column(DateTime, default=utcnow)

    author = relationship("User")


class Activity(Base):
    __tablename__ = "activities"

    id = Column(Integer, primary_key=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    actor_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    kind = Column(String(30), nullable=False)
    summary = Column(String(500), nullable=False)
    file_id = Column(Integer, ForeignKey("files.id", ondelete="SET NULL"), nullable=True)
    change_id = Column(Integer, ForeignKey("changesets.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=utcnow)

    actor = relationship("User")


class ChangeSet(Base):
    __tablename__ = "changesets"

    id = Column(Integer, primary_key=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    author_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=False, default="")
    status = Column(String(10), nullable=False, default="open")
    decided_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    created_at = Column(DateTime, default=utcnow)
    decided_at = Column(DateTime, nullable=True)

    author = relationship("User", foreign_keys=[author_id])
    decided_by = relationship("User", foreign_keys=[decided_by_id])
    files = relationship("ChangeSetFile", cascade="all, delete-orphan", order_by="ChangeSetFile.path")


class ChangeSetFile(Base):
    __tablename__ = "changeset_files"

    id = Column(Integer, primary_key=True)
    changeset_id = Column(Integer, ForeignKey("changesets.id", ondelete="CASCADE"), nullable=False, index=True)
    path = Column(String(500), nullable=False)
    action = Column(String(10), nullable=False)
    base_content = Column(Text, nullable=False, default="")
    new_content = Column(Text, nullable=False, default="")
