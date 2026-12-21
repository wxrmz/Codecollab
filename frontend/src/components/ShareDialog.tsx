"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Copy, Link2, RefreshCw, UserPlus } from "lucide-react";
import api, { errMsg } from "@/lib/api";
import Modal from "@/components/ui/Modal";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { Avatar } from "@/components/CommentPanel";
import { Member, Role, UserRef } from "@/types";

const ASSIGNABLE: { role: Exclude<Role, "owner">; hint: string }[] = [
  { role: "viewer", hint: "Reads code and comments" },
  { role: "reviewer", hint: "Also comments, reviews, runs analysis" },
  { role: "editor", hint: "Also edits files and runs code" },
];

interface Props { projectId: number; role: Role; me: UserRef; onClose: () => void; onLeft: () => void }

export default function ShareDialog({ projectId, role, me, onClose, onLeft }: Props) {
  const confirm = useConfirm();
  const isOwner = role === "owner";
  const [members, setMembers] = useState<Member[]>([]);
  const [username, setUsername] = useState("");
  const [newRole, setNewRole] = useState<Exclude<Role, "owner">>("editor");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.get<Member[]>(`/api/projects/${projectId}/members`).then((r) => setMembers(r.data))
      .catch((e) => toast.error(errMsg(e, "Could not load members.")));
  }, [projectId]);
  useEffect(load, [load]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) return;
    setBusy(true);
    try {
      await api.post(`/api/projects/${projectId}/members`, { username: username.trim(), role: newRole });
      setUsername("");
      load();
    } catch (err) { toast.error(errMsg(err, "Could not add the member.")); }
    finally { setBusy(false); }
  };

  const change = async (m: Member, r: Role) => {
    try {
      await api.patch(`/api/projects/${projectId}/members/${m.user.id}`, { role: r });
      load();
    } catch (err) { toast.error(errMsg(err, "Could not change the role.")); }
  };

  const remove = async (m: Member) => {
    const self = m.user.id === me.id;
    const ok = await confirm({
      title: self ? "Leave this project?" : `Remove ${m.user.username}?`,
      body: self ? "You will lose access until the owner adds you again." : "They lose access to the project and its files.",
      confirmLabel: self ? "Leave" : "Remove", danger: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/api/projects/${projectId}/members/${m.user.id}`);
      if (self) onLeft(); else load();
    } catch (err) { toast.error(errMsg(err, "Could not remove the member.")); }
  };

  return (
    <Modal title="Project access" onClose={onClose}>
      {isOwner && (
        <form onSubmit={add} className="mb-5">
          <label htmlFor="invite" className="block text-[13px] font-medium mb-1.5">Invite by username</label>
          <div className="flex gap-2">
            <input id="invite" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Username"
              className="field h-9" autoFocus />
            <select value={newRole} onChange={(e) => setNewRole(e.target.value as Exclude<Role, "owner">)}
              aria-label="Role" className="field h-9 !w-auto capitalize">
              {ASSIGNABLE.map((a) => <option key={a.role} value={a.role}>{a.role[0].toUpperCase() + a.role.slice(1)}</option>)}
            </select>
            <button disabled={busy || !username.trim()} className="btn-primary h-9 shrink-0"><UserPlus size={15} /> Invite</button>
          </div>
          <p className="mt-1.5 text-[12px] text-editor-muted">{ASSIGNABLE.find((a) => a.role === newRole)?.hint}.</p>
        </form>
      )}
      <p className="section-label mb-2">{members.length} member{members.length === 1 ? "" : "s"}</p>
      <ul className="rounded-xl border border-editor-border divide-y divide-editor-border">
        {members.map((m) => (
          <li key={m.user.id} className="item-in flex items-center gap-2.5 px-3 h-12">
            <Avatar user={m.user} size={28} />
            <span className="text-[13px] font-medium flex-1 truncate">{m.user.username}{m.user.id === me.id && <span className="text-editor-muted"> (you)</span>}</span>
            {isOwner && m.role !== "owner" ? (
              <select value={m.role} onChange={(e) => change(m, e.target.value as Role)}
                aria-label={`Role of ${m.user.username}`} className="field h-7 !w-auto !py-0 !text-[12px]">
                {ASSIGNABLE.map((a) => <option key={a.role} value={a.role}>{a.role[0].toUpperCase() + a.role.slice(1)}</option>)}
              </select>
            ) : <span className="chip capitalize">{m.role}</span>}
            {m.role !== "owner" && (isOwner || m.user.id === me.id) && (
              <button onClick={() => remove(m)} className="btn-ghost h-7 px-2 text-[12px] hover:!text-editor-red">
                {m.user.id === me.id ? "Leave" : "Remove"}
              </button>
            )}
          </li>
        ))}
      </ul>
      {isOwner && <ShareLinkSection projectId={projectId} />}
    </Modal>
  );
}

function ShareLinkSection({ projectId }: { projectId: number }) {
  const confirm = useConfirm();
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.get<{ token: string | null }>(`/api/projects/${projectId}/share-link`).then((r) => setToken(r.data.token)).catch(() => setToken(null));
  }, [projectId]);
  const url = token ? `${window.location.origin}/s/${token}` : "";

  const call = async (method: "post" | "delete", done: string) => {
    setBusy(true);
    try {
      const r = await api[method]<{ token: string | null }>(`/api/projects/${projectId}/share-link`);
      setToken(r.data.token);
      toast.success(done);
    } catch (e) { toast.error(errMsg(e, "Could not change the link.")); }
    finally { setBusy(false); }
  };
  const rotate = async () => {
    const ok = await confirm({ title: "Create a new link?", body: "The current link stops working for everyone who has it.", confirmLabel: "New link" });
    if (ok) call("post", "New link created");
  };
  const copy = () => navigator.clipboard.writeText(url).then(() => toast.success("Link copied"), () => toast.error("Could not copy"));

  return (
    <section className="mt-6 pt-5 border-t border-editor-border">
      <div className="flex items-center gap-2 mb-1.5">
        <Link2 size={14} /><span className="text-[13px] font-medium">Read-only link</span>
        {token && <span className="chip !h-5 text-editor-green border-editor-green/30">On</span>}
      </div>
      <p className="text-[12px] text-editor-muted mb-3">Anyone with the link can read the files, without an account. They cannot see comments, chat or members.</p>
      {token === undefined ? <div className="skeleton h-9" /> : token ? (
        <div className="fade-swap">
          <div className="flex gap-2">
            <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="field h-9 font-mono !text-[12px]" aria-label="Share link" />
            <button onClick={copy} className="btn-secondary h-9 shrink-0"><Copy size={14} /> Copy</button>
          </div>
          <div className="flex gap-2 mt-2">
            <button onClick={rotate} disabled={busy} className="btn-ghost h-7 px-2 text-[12px]"><RefreshCw size={12} /> New link</button>
            <button onClick={() => call("delete", "Link turned off")} disabled={busy} className="btn-ghost h-7 px-2 text-[12px] hover:!text-editor-red">Turn off</button>
          </div>
        </div>
      ) : (
        <button onClick={() => call("post", "Link created")} disabled={busy} className="btn-secondary"><Link2 size={14} /> Create link</button>
      )}
    </section>
  );
}
