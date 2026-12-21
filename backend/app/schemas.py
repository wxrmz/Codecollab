import re
from datetime import datetime
from typing import Literal
from pydantic import AliasChoices, BaseModel, SecretStr, Field, field_validator, model_validator

MAX_CONTENT_BYTES = 2 * 1024 * 1024
_NAME_RE = re.compile(r"^[\w\-. /]+$")


def validate_filename(v: str) -> str:
    v = v.strip().strip("/")
    v = re.sub(r"/+", "/", v)
    if not v:
        raise ValueError("Name cannot be empty")
    if len(v) > 500:
        raise ValueError("Name too long")
    if not _NAME_RE.match(v):
        raise ValueError("Invalid characters in name")
    if any(part in ("", ".", "..") or part.strip() != part for part in v.split("/")):
        raise ValueError("Invalid path segment in name")
    return v


AvatarV = Field(default=0, validation_alias=AliasChoices("avatar_v", "avatar_version"))


class UserRef(BaseModel):
    id: int
    username: str
    avatar_v: int = AvatarV
    model_config = {"from_attributes": True}


class UserCreate(BaseModel):
    username: str
    email: str = Field(max_length=255)
    password: str = Field(max_length=128)

    @field_validator("username")
    @classmethod
    def username_valid(cls, v: str) -> str:
        v = v.strip()
        if not 3 <= len(v) <= 50:
            raise ValueError("Username must be 3–50 characters")
        if not re.match(r"^[\w.\-]+$", v):
            raise ValueError("Username may contain letters, digits, '.', '-' and '_'")
        return v

    @field_validator("email")
    @classmethod
    def email_valid(cls, v: str) -> str:
        v = v.strip().lower()
        if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", v):
            raise ValueError("Invalid email address")
        return v

    @field_validator("password")
    @classmethod
    def password_valid(cls, v: str) -> str:
        if len(v) < 8:
            raise ValueError("Password must be at least 8 characters")
        return v


class UserLogin(BaseModel):
    username: str = Field(max_length=50)
    password: str = Field(max_length=128)


class UserResponse(BaseModel):
    id: int
    username: str
    email: str
    created_at: datetime
    bio: str = ""
    avatar_v: int = AvatarV
    model_config = {"from_attributes": True}


class AuthResponse(BaseModel):
    user: UserResponse


TEMPLATES = ("empty", "python", "node", "typescript", "java", "cpp", "go")


class ProjectCreate(BaseModel):
    name: str
    template: Literal["empty", "python", "node", "typescript", "java", "cpp", "go"] = "empty"
    org_id: int | None = None

    @field_validator("name")
    @classmethod
    def name_valid(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Project name cannot be empty")
        if len(v) > 200:
            raise ValueError("Project name must be 200 characters or fewer")
        return v


ReviewStatus = Literal["approved", "changes_requested", "commented"]


class ReviewSummaryItem(BaseModel):
    reviewer: UserRef
    status: ReviewStatus
    created_at: datetime


class ProjectResponse(BaseModel):
    id: int
    name: str
    created_at: datetime
    owner: UserRef
    role: str
    review_summary: list[ReviewSummaryItem] = []
    org: "OrgRef | None" = None
    pinned: bool = False
    position: int = 0


class ProjectPin(BaseModel):
    pinned: bool


class ProjectOrder(BaseModel):
    ids: list[int] = Field(max_length=2000)


class ProjectMove(BaseModel):
    org_id: int | None


class OrgRef(BaseModel):
    id: int
    name: str
    model_config = {"from_attributes": True}


class OrgCreate(BaseModel):
    name: str
    description: str = Field(default="", max_length=300)

    @field_validator("name")
    @classmethod
    def name_valid(cls, v: str) -> str:
        v = v.strip()
        if not 2 <= len(v) <= 100:
            raise ValueError("Organization name must be 2–100 characters")
        return v

    @field_validator("description")
    @classmethod
    def desc_strip(cls, v: str) -> str:
        return v.strip()


OrgAssignable = Literal["admin", "moderator", "member"]


class OrgMemberAdd(BaseModel):
    username: str = Field(max_length=50)
    role: OrgAssignable = "member"


class OrgMemberUpdate(BaseModel):
    role: OrgAssignable


class OrgMemberResponse(BaseModel):
    user: UserRef
    role: str
    joined_at: datetime
    muted_until: datetime | None = None


class OrgMute(BaseModel):
    duration: Literal["10m", "1h", "24h", "off"]


class OrgTransfer(BaseModel):
    user_id: int


class OrgEventResponse(BaseModel):
    id: int
    kind: str
    detail: str
    actor: UserRef
    target: UserRef | None
    created_at: datetime
    model_config = {"from_attributes": True}


class OrgBanResponse(BaseModel):
    user: UserRef
    by: UserRef
    created_at: datetime
    model_config = {"from_attributes": True}


REACTIONS = ("👍", "❤️", "😂", "🎉", "👀", "🚀")


class OrgMessageCreate(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    reply_to_id: int | None = None

    @field_validator("text")
    @classmethod
    def not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Message cannot be empty")
        return v.rstrip()


class OrgMessageEdit(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    _blank = field_validator("text")(OrgMessageCreate.not_blank.__func__)


class ReactionToggle(BaseModel):
    emoji: Literal["👍", "❤️", "😂", "🎉", "👀", "🚀"]


class OrgReplyRef(BaseModel):
    id: int
    author: UserRef
    text: str
    deleted: bool


class ReactionOut(BaseModel):
    emoji: str
    user_ids: list[int]


class OrgMessageResponse(BaseModel):
    id: int
    org_id: int
    author: UserRef
    text: str
    reply_to: OrgReplyRef | None
    edited: bool
    deleted: bool
    reactions: list[ReactionOut]
    created_at: datetime


class ProfileUpdate(BaseModel):
    bio: str = Field(max_length=300)

    @field_validator("bio")
    @classmethod
    def strip(cls, v: str) -> str:
        return v.strip()


class ProfileRecent(BaseModel):
    kind: str
    summary: str
    project_id: int
    project_name: str
    created_at: datetime


class ProfileLanguage(BaseModel):
    name: str
    files: int


class ProfileResponse(BaseModel):
    user: UserResponse
    days: dict[str, int]
    totals: dict[str, int]
    languages: list[ProfileLanguage]
    recent: list[ProfileRecent]


class OrgResponse(BaseModel):
    id: int
    name: str
    description: str
    created_at: datetime
    role: str
    member_count: int
    project_count: int
    avatar_v: int = 0


class OrgDetail(OrgResponse):
    members: list[OrgMemberResponse]


class MemberAdd(BaseModel):
    username: str = Field(max_length=50)
    role: Literal["viewer", "reviewer", "editor"]


class MemberUpdate(BaseModel):
    role: Literal["viewer", "reviewer", "editor"]


class MemberResponse(BaseModel):
    user: UserRef
    role: str


class ReviewCreate(BaseModel):
    status: ReviewStatus
    body: str = Field(default="", max_length=10000)


class ReviewResponse(BaseModel):
    id: int
    status: str
    body: str
    author: UserRef
    created_at: datetime
    model_config = {"from_attributes": True}


class SearchHit(BaseModel):
    file_id: int
    name: str
    line: int
    text: str


class FileListItem(BaseModel):
    id: int
    project_id: int
    name: str
    model_config = {"from_attributes": True}


class FileResponse(FileListItem):
    content: str


class FileCreate(BaseModel):
    name: str

    @field_validator("name")
    @classmethod
    def name_valid(cls, v: str) -> str:
        return validate_filename(v)


class FolderCreate(BaseModel):
    path: str

    @field_validator("path")
    @classmethod
    def path_valid(cls, v: str) -> str:
        return validate_filename(v)


class FileUpdate(BaseModel):
    content: str

    @field_validator("content")
    @classmethod
    def content_size(cls, v: str) -> str:
        if len(v.encode("utf-8")) > MAX_CONTENT_BYTES:
            raise ValueError("File content exceeds the 2 MB limit")
        return v


_GITHUB_RE = re.compile(
    r"^(?:https?://(?:www\.)?github\.com/)?([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))/([A-Za-z0-9._-]{1,100}?)(?:\.git)?"
    r"(?:/tree/([\w.\-/]{1,200}))?/?$")


class GithubImport(BaseModel):
    url: str = Field(max_length=400)
    owner: str = ""
    repo: str = ""
    ref: str = "HEAD"

    @model_validator(mode="after")
    def parse(self):
        m = _GITHUB_RE.match(self.url.strip())
        if not m or m.group(2) in (".", "..") or ".." in (m.group(3) or ""):
            raise ValueError("Enter a GitHub repository as owner/repo or https://github.com/owner/repo")
        self.owner, self.repo, self.ref = m.group(1), m.group(2), (m.group(3) or "HEAD").strip("/")
        return self


class ZipSkipped(BaseModel):
    name: str
    reason: str


class ZipUploadResponse(BaseModel):
    created: list[FileListItem]
    skipped: list[ZipSkipped]


class SnapshotCreate(BaseModel):
    message: str = Field(default="", max_length=500)


class SnapshotResponse(BaseModel):
    id: int
    file_id: int
    message: str
    author: UserRef
    created_at: datetime
    model_config = {"from_attributes": True}


class SnapshotDetail(SnapshotResponse):
    content: str


def comment_text(v: str) -> str:
    v = v.strip()
    if not v:
        raise ValueError("Comment text cannot be empty")
    if len(v) > 5000:
        raise ValueError("Comment must be 5000 characters or fewer")
    return v


class CommentCreate(BaseModel):
    line_number: int = Field(ge=1)
    text: str
    parent_id: int | None = None
    suggestion: str | None = Field(default=None, max_length=20000)

    @field_validator("text")
    @classmethod
    def text_valid(cls, v: str) -> str:
        return comment_text(v)


class CommentEdit(BaseModel):
    text: str

    @field_validator("text")
    @classmethod
    def text_valid(cls, v: str) -> str:
        return comment_text(v)


class CommentResolve(BaseModel):
    resolved: bool


class CommentResponse(BaseModel):
    id: int
    file_id: int
    line_number: int
    text: str
    author: UserRef
    parent_id: int | None
    resolved: bool
    suggestion: str | None
    created_at: datetime
    updated_at: datetime
    model_config = {"from_attributes": True}


class AnalysisResultResponse(BaseModel):
    id: int
    file_id: int
    line_number: int
    column: int | None
    issue_type: str
    severity: str
    message: str
    model_config = {"from_attributes": True}


class TerminalStart(BaseModel):
    file_id: int
    cols: int = Field(default=100, ge=20, le=400)
    rows: int = Field(default=24, ge=5, le=200)


class TerminalState(BaseModel):
    running: bool
    session: bool = False
    file_name: str | None = None
    started_by: UserRef | None = None
    exit_code: int | None = None
    duration_ms: int | None = None
    output: str = ""
    seq: int = 0


class NotificationResponse(BaseModel):
    id: int
    kind: str
    text: str
    project_id: int | None
    project_name: str | None
    org_id: int | None = None
    org_name: str | None = None
    file_id: int | None
    file_name: str | None
    line: int | None
    change_id: int | None
    actor: UserRef
    read: bool
    created_at: datetime


class NotificationList(BaseModel):
    items: list[NotificationResponse]
    unread: int


class NotificationsRead(BaseModel):
    ids: list[int] = Field(default_factory=list, max_length=500)
    all: bool = False


class ChatCreate(BaseModel):
    text: str = Field(min_length=1, max_length=4000)

    @field_validator("text")
    @classmethod
    def not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Message cannot be empty")
        return v.rstrip()


class ChatMessageResponse(BaseModel):
    id: int
    project_id: int
    text: str
    author: UserRef
    created_at: datetime
    model_config = {"from_attributes": True}


class ActivityResponse(BaseModel):
    id: int
    kind: str
    summary: str
    actor: UserRef
    file_id: int | None
    change_id: int | None
    created_at: datetime
    model_config = {"from_attributes": True}


MAX_CHANGE_FILES = 50


class ChangeFileIn(BaseModel):
    path: str
    content: str = Field(default="", max_length=MAX_CONTENT_BYTES)
    delete: bool = False

    @field_validator("path")
    @classmethod
    def path_valid(cls, v: str) -> str:
        return validate_filename(v)


class ChangeSetCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=20000)
    files: list[ChangeFileIn] = Field(min_length=1, max_length=MAX_CHANGE_FILES)

    @field_validator("title")
    @classmethod
    def title_valid(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Title cannot be empty")
        return v


class ChangeSetDecision(BaseModel):
    note: str = Field(default="", max_length=2000)


class ChangeFileOut(BaseModel):
    path: str
    action: Literal["add", "modify", "delete"]
    base_content: str
    new_content: str
    current_content: str | None
    conflict: bool


class ChangeSetSummary(BaseModel):
    id: int
    title: str
    status: Literal["open", "merged", "closed"]
    author: UserRef
    decided_by: UserRef | None
    created_at: datetime
    decided_at: datetime | None
    file_count: int


class ChangeSetDetail(ChangeSetSummary):
    description: str
    files: list[ChangeFileOut]


class ShareLink(BaseModel):
    token: str | None


class PublicFile(BaseModel):
    id: int
    name: str


class PublicProject(BaseModel):
    name: str
    files: list[PublicFile]
    folders: list[str]


class PublicFileContent(BaseModel):
    id: int
    name: str
    content: str


_GH_NAME = re.compile(r"^[A-Za-z0-9_.-]{1,100}$")
_GH_BRANCH = re.compile(r"^(?!/)(?!.*\.\.)(?!.*//)[A-Za-z0-9._/-]{1,200}(?<!/)$")
_GH_TOKEN = re.compile(r"^[A-Za-z0-9_]{20,255}$")


class GithubPush(BaseModel):
    owner: str
    repo: str
    branch: str = "main"
    message: str = Field(min_length=1, max_length=500)
    token: SecretStr

    @model_validator(mode="after")
    def check(self):
        if not _GH_NAME.match(self.owner) or not _GH_NAME.match(self.repo) or self.repo in (".", ".."):
            raise ValueError("Enter the repository as owner and name, e.g. octocat / hello-world")
        if not _GH_BRANCH.match(self.branch):
            raise ValueError("Invalid branch name")
        if not _GH_TOKEN.match(self.token.get_secret_value()):
            raise ValueError("That does not look like a GitHub token")
        return self


class GithubPushResult(BaseModel):
    commit_url: str
    files: int


ProjectResponse.model_rebuild()
