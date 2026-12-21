export type Role = "viewer" | "reviewer" | "editor" | "owner";
export type ReviewStatus = "approved" | "changes_requested" | "commented";
export type Severity = "error" | "warning" | "info";

export interface UserRef { id: number; username: string; avatar_v?: number }

export interface User extends UserRef {
  email: string;
  created_at: string;
  bio?: string;
}

export interface ReviewSummaryItem { reviewer: UserRef; status: ReviewStatus; created_at: string }

export interface Project {
  id: number;
  name: string;
  created_at: string;
  owner: UserRef;
  role: Role;
  review_summary: ReviewSummaryItem[];
  org: OrgRef | null;
  pinned: boolean;
  position: number;
}

export type OrgRole = "owner" | "admin" | "moderator" | "member";
export interface OrgRef { id: number; name: string }
export interface Org extends OrgRef {
  description: string;
  created_at: string;
  role: OrgRole;
  member_count: number;
  project_count: number;
  avatar_v?: number;
}
export interface OrgMember { user: UserRef; role: OrgRole; joined_at: string; muted_until: string | null }
export interface OrgEvent { id: number; kind: string; detail: string; actor: UserRef; target: UserRef | null; created_at: string }
export interface OrgBan { user: UserRef; by: UserRef; created_at: string }
export interface OrgReplyRef { id: number; author: UserRef; text: string; deleted: boolean }
export interface OrgMessage {
  id: number;
  org_id: number;
  author: UserRef;
  text: string;
  reply_to: OrgReplyRef | null;
  edited: boolean;
  deleted: boolean;
  reactions: { emoji: string; user_ids: number[] }[];
  created_at: string;
}
export interface Profile {
  user: User;
  days: Record<string, number>;
  totals: { projects: number; comments: number; messages: number; changes_merged: number; reviews: number };
  languages: { name: string; files: number }[];
  recent: { kind: string; summary: string; project_id: number; project_name: string; created_at: string }[];
}
export interface OrgDetail extends Org { members: OrgMember[] }

export interface Member { user: UserRef; role: Role }

export interface Review { id: number; status: ReviewStatus; body: string; author: UserRef; created_at: string }

export interface FileItem { id: number; project_id: number; name: string }

export interface ZipUploadResult { created: FileItem[]; skipped: { name: string; reason: string }[] }

export interface SearchHit { file_id: number; name: string; line: number; text: string }

export interface Snapshot { id: number; file_id: number; message: string; author: UserRef; created_at: string }

export interface SnapshotDetail extends Snapshot { content: string }

export interface Comment {
  id: number;
  file_id: number;
  line_number: number;
  text: string;
  author: UserRef;
  parent_id: number | null;
  resolved: boolean;
  suggestion: string | null;
  created_at: string;
  updated_at: string;
}

export interface AnalysisResult {
  id: number;
  file_id: number;
  line_number: number;
  column: number | null;
  issue_type: string;
  severity: Severity;
  message: string;
}

export interface PresenceUser { user_id: number; username: string }

export interface ProjectPresenceUser extends PresenceUser { file_id: number | null }

export interface Viewport { user_id: number; file_id: number; top: number; cursor: number }

export type NotificationKind = "mention" | "reply" | "review" | "chat_mention" | "org_mention" | "member_added"
  | "change_opened" | "change_merged" | "change_closed";

export interface AppNotification {
  id: number;
  kind: NotificationKind;
  text: string;
  project_id: number | null;
  project_name: string | null;
  org_id?: number | null;
  org_name?: string | null;
  file_id: number | null;
  file_name: string | null;
  line: number | null;
  change_id: number | null;
  actor: UserRef;
  read: boolean;
  created_at: string;
}

export interface NotificationList { items: AppNotification[]; unread: number }

export interface ChatMessage { id: number; project_id: number; text: string; author: UserRef; created_at: string }

export interface Activity {
  id: number;
  kind: string;
  summary: string;
  actor: UserRef;
  file_id: number | null;
  change_id: number | null;
  created_at: string;
}

export type ChangeStatus = "open" | "merged" | "closed";

export interface ChangeSetSummary {
  id: number;
  title: string;
  status: ChangeStatus;
  author: UserRef;
  decided_by: UserRef | null;
  created_at: string;
  decided_at: string | null;
  file_count: number;
}

export interface ChangeFile {
  path: string;
  action: "add" | "modify" | "delete";
  base_content: string;
  new_content: string;
  current_content: string | null;
  conflict: boolean;
}

export interface ChangeSetDetail extends ChangeSetSummary { description: string; files: ChangeFile[] }

export interface TerminalState {
  running: boolean;
  session: boolean;
  file_name: string | null;
  started_by: UserRef | null;
  exit_code: number | null;
  duration_ms: number | null;
  output: string;
  seq: number;
}

export interface PublicProject { name: string; files: { id: number; name: string }[]; folders: string[] }

const RANK: Record<Role, number> = { viewer: 0, reviewer: 1, editor: 2, owner: 3 };
export const atLeast = (role: Role | undefined, min: Role) => role !== undefined && RANK[role] >= RANK[min];
