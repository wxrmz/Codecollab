"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Ban, Crown, MoreHorizontal, ShieldCheck, Trash2, UserPlus, Volume2, VolumeX } from "lucide-react";
import { toast } from "sonner";
import api, { errMsg } from "@/lib/api";
import { EASE_OUT, itemVariants, layoutSpring, popVariants } from "@/lib/motion";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { Avatar } from "@/components/ui/Chrome";
import { utc } from "@/components/OrgChat";
import { OrgBan, OrgDetail, OrgMember, OrgRole } from "@/types";

export const ORG_RANK: Record<OrgRole, number> = { member: 0, moderator: 1, admin: 2, owner: 3 };
const LABEL: Record<OrgRole, string> = { owner: "Owner", admin: "Admin", moderator: "Moderator", member: "Member" };
const ASSIGNABLE: OrgRole[] = ["admin", "moderator", "member"];
const MUTES = [["10m", "10 minutes"], ["1h", "1 hour"], ["24h", "24 hours"]] as const;
const fmt = (iso: string) => utc(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default function OrgMembers({ org, setOrg, me }: { org: OrgDetail; setOrg: (o: OrgDetail) => void; me: number }) {
  const confirm = useConfirm();
  const myRank = ORG_RANK[org.role];
  const canInvite = myRank >= ORG_RANK.admin;
  const roles = ASSIGNABLE.filter((r) => ORG_RANK[r] < myRank);
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<OrgRole>("member");
  const [busy, setBusy] = useState(false);
  const [bans, setBans] = useState<OrgBan[] | null>(null);

  useEffect(() => {
    if (!canInvite) return;
    api.get<OrgBan[]>(`/api/orgs/${org.id}/bans`).then((r) => setBans(r.data)).catch(() => setBans([]));
  }, [org.id, canInvite]);

  const run = async (fn: () => Promise<{ data: OrgDetail }>, ok: string, fail: string) => {
    try { setOrg((await fn()).data); toast.success(ok); return true; } catch (err) { toast.error(errMsg(err, fail)); return false; }
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = username.trim();
    setBusy(true);
    if (await run(() => api.post(`/api/orgs/${org.id}/members`, { username: name, role }), `${name} added`, "Could not add the member.")) setUsername("");
    setBusy(false);
  };
  const changeRole = (m: OrgMember, r: OrgRole) =>
    run(() => api.patch(`/api/orgs/${org.id}/members/${m.user.id}`, { role: r }), `${m.user.username} is now ${LABEL[r].toLowerCase()}`, "Could not change the role.");
  const mute = (m: OrgMember, duration: string) =>
    run(() => api.put(`/api/orgs/${org.id}/members/${m.user.id}/mute`, { duration }),
      duration === "off" ? `${m.user.username} can post again` : `${m.user.username} is muted`, "Could not change the mute.");
  const drop = (uid: number) => setOrg({ ...org, members: org.members.filter((x) => x.user.id !== uid), member_count: org.member_count - 1 });
  const remove = async (m: OrgMember) => {
    if (!(await confirm({ title: `Remove ${m.user.username}?`, body: "They lose access to every project in this organization. They can be added again later.", confirmLabel: "Remove", danger: true }))) return;
    try { await api.delete(`/api/orgs/${org.id}/members/${m.user.id}`); drop(m.user.id); toast.success(`${m.user.username} removed`); }
    catch (err) { toast.error(errMsg(err, "Could not remove the member.")); }
  };
  const ban = async (m: OrgMember) => {
    if (!(await confirm({ title: `Ban ${m.user.username}?`, body: "They are removed now and cannot be added back until someone lifts the ban.", confirmLabel: "Ban", danger: true }))) return;
    try {
      await api.post(`/api/orgs/${org.id}/bans/${m.user.id}`);
      drop(m.user.id);
      setBans((b) => [{ user: m.user, by: org.members.find((x) => x.user.id === me)!.user, created_at: new Date().toISOString() }, ...(b ?? [])]);
      toast.success(`${m.user.username} banned`);
    } catch (err) { toast.error(errMsg(err, "Could not ban.")); }
  };
  const unban = async (b: OrgBan) => {
    try { await api.delete(`/api/orgs/${org.id}/bans/${b.user.id}`); setBans((x) => (x ?? []).filter((y) => y.user.id !== b.user.id)); toast.success(`Ban on ${b.user.username} lifted`); }
    catch (err) { toast.error(errMsg(err, "Could not lift the ban.")); }
  };
  const transfer = async (m: OrgMember) => {
    if (!(await confirm({ title: `Make ${m.user.username} the owner?`, body: `You become an admin of ${org.name}. Only the new owner can give ownership back or delete the organization.`, confirmLabel: "Transfer ownership", danger: true }))) return;
    run(() => api.post(`/api/orgs/${org.id}/transfer`, { user_id: m.user.id }), `${m.user.username} now owns ${org.name}`, "Could not transfer ownership.");
  };

  const sorted = [...org.members].sort((a, b) => ORG_RANK[b.role] - ORG_RANK[a.role] || a.user.username.localeCompare(b.user.username));

  return (
    <div className="max-w-3xl space-y-8">
      {canInvite && (
        <form onSubmit={add} className="card p-5 flex flex-wrap gap-3 items-end">
          <label className="flex-1 min-w-[14rem]">
            <span className="block text-[15px] font-medium mb-2">Add by username</span>
            <input value={username} onChange={(e) => setUsername(e.target.value)} maxLength={50} placeholder="username" className="field h-12" />
          </label>
          <select value={role} onChange={(e) => setRole(e.target.value as OrgRole)} aria-label="Role" className="field h-12 w-40 !py-0">
            {roles.map((r) => <option key={r} value={r}>{LABEL[r]}</option>)}
          </select>
          <button disabled={busy || !username.trim()} className="btn-primary"><UserPlus size={18} /> Add</button>
        </form>
      )}

      <ul className="card divide-y divide-editor-border">
        <AnimatePresence initial={false}>
          {sorted.map((m) => {
            const manageable = m.user.id !== me && ORG_RANK[m.role] < myRank;
            const muted = m.muted_until && utc(m.muted_until) > new Date();
            return (
              <motion.li key={m.user.id} layout="position" variants={itemVariants} initial="hidden" animate="show"
                exit={{ opacity: 0, height: 0, transition: { duration: 0.2, ease: EASE_OUT } }} transition={{ layout: layoutSpring }}
                className="flex items-center gap-4 px-5 min-h-[76px] py-3">
                <Avatar user={m.user} size={42} />
                <div className="flex-1 min-w-0">
                  <p className="text-[16.5px] font-medium truncate flex items-center gap-2">
                    {m.user.username}{m.user.id === me && <span className="text-editor-faint font-normal">· you</span>}
                    {m.role === "owner" && <Crown size={15} className="text-editor-muted shrink-0" aria-label="Owner" />}
                  </p>
                  <p className="text-[14px] text-editor-muted flex items-center gap-2 flex-wrap">
                    Joined {fmt(m.joined_at)}
                    {muted && <span className="inline-flex items-center gap-1 text-editor-yellow"><VolumeX size={13} /> muted until {utc(m.muted_until!).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</span>}
                  </p>
                </div>
                {manageable && roles.length > 1 ? (
                  <select value={m.role} onChange={(e) => changeRole(m, e.target.value as OrgRole)} aria-label={`Role of ${m.user.username}`}
                    className="field h-11 w-36 !py-0 max-sm:hidden">
                    {roles.map((r) => <option key={r} value={r}>{LABEL[r]}</option>)}
                  </select>
                ) : (
                  <span className="chip">{LABEL[m.role]}</span>
                )}
                {(manageable || (org.role === "owner" && m.user.id !== me)) && (
                  <MemberMenu m={m} muted={!!muted} canMod={manageable} canAdmin={manageable && myRank >= ORG_RANK.admin}
                    isOwner={org.role === "owner"} roles={manageable && roles.length > 1 ? roles : []}
                    onRole={(r) => changeRole(m, r)} onMute={(d) => mute(m, d)} onRemove={() => remove(m)} onBan={() => ban(m)} onTransfer={() => transfer(m)} />
                )}
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>

      {canInvite && bans !== null && bans.length > 0 && (
        <section className="fade-swap">
          <h3 className="text-[17px] font-semibold mb-3 flex items-center gap-2"><Ban size={17} className="text-editor-muted" /> Banned</h3>
          <ul className="card divide-y divide-editor-border">
            <AnimatePresence initial={false}>
              {bans.map((b) => (
                <motion.li key={b.user.id} variants={itemVariants} initial="hidden" animate="show" exit={{ opacity: 0, height: 0 }}
                  className="flex items-center gap-4 px-5 h-[68px] overflow-hidden">
                  <Avatar user={b.user} size={36} />
                  <div className="flex-1 min-w-0">
                    <p className="text-[16px] font-medium truncate">{b.user.username}</p>
                    <p className="text-[13.5px] text-editor-muted">Banned by {b.by.username} · {fmt(b.created_at)}</p>
                  </div>
                  <button onClick={() => unban(b)} className="btn-secondary h-10">Lift ban</button>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </section>
      )}
    </div>
  );
}

function MemberMenu({ m, muted, canMod, canAdmin, isOwner, roles, onRole, onMute, onRemove, onBan, onTransfer }: {
  m: OrgMember; muted: boolean; canMod: boolean; canAdmin: boolean; isOwner: boolean; roles: OrgRole[];
  onRole: (r: OrgRole) => void; onMute: (d: string) => void; onRemove: () => void; onBan: () => void; onTransfer: () => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("mousedown", down);
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("mousedown", down); window.removeEventListener("keydown", key); };
  }, [open]);
  const item = (label: React.ReactNode, fn: () => void, danger = false) => (
    <button role="menuitem" onClick={() => { setOpen(false); fn(); }}
      className={`w-full flex items-center gap-2.5 h-10 px-3 rounded-lg text-[14.5px] text-left transition-colors hover:bg-editor-surface ${danger ? "text-editor-red" : ""}`}>
      {label}
    </button>
  );
  return (
    <div ref={box} className="relative">
      <button onClick={() => setOpen((v) => !v)} className="icon-btn" aria-label={`Manage ${m.user.username}`} aria-haspopup="menu" aria-expanded={open}>
        <MoreHorizontal size={19} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div role="menu" variants={popVariants} initial="hidden" animate="show" exit="exit"
            className="absolute right-0 top-11 z-30 w-60 rounded-xl border border-editor-border-strong bg-editor-panel shadow-pop p-1.5 origin-top-right">
            {roles.length > 0 && (
              <div className="sm:hidden">
                <p className="px-3 pt-1 pb-1.5 text-[12px] font-medium text-editor-faint uppercase tracking-wide">Role</p>
                {roles.map((r) => item(<><ShieldCheck size={16} /> {LABEL[r]}{m.role === r && " ✓"}</>, () => onRole(r)))}
                <div className="my-1.5 h-px bg-editor-border" />
              </div>
            )}
            {canMod && (muted
              ? item(<><Volume2 size={16} /> Unmute</>, () => onMute("off"))
              : MUTES.map(([d, label]) => <div key={d}>{item(<><VolumeX size={16} /> Mute for {label}</>, () => onMute(d))}</div>))}
            {canAdmin && <>
              <div className="my-1.5 h-px bg-editor-border" />
              {item(<><Trash2 size={16} /> Remove from org</>, onRemove, true)}
              {item(<><Ban size={16} /> Ban</>, onBan, true)}
            </>}
            {isOwner && <>
              <div className="my-1.5 h-px bg-editor-border" />
              {item(<><Crown size={16} /> Transfer ownership</>, onTransfer, true)}
            </>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
