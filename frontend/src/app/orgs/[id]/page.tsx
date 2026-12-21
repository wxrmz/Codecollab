"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Building2, DoorOpen, History, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import api, { errMsg } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { Avatar, Spinner, TopBar } from "@/components/ui/Chrome";
import OrgAvatar from "@/components/ui/OrgAvatar";
import AvatarUpload from "@/components/AvatarUpload";
import OrgChat, { utc } from "@/components/OrgChat";
import OrgMembers, { ORG_RANK } from "@/components/OrgMembers";
import { timeAgo } from "@/lib/format";
import GlyphField from "@/components/ui/GlyphField";
import CreateProjectModal from "@/components/CreateProjectModal";
import ProjectBoard, { useProjectActions } from "@/components/ProjectBoard";
import { Org, OrgDetail, OrgEvent, Project } from "@/types";
import { EASE_OUT, layoutSpring, smooth } from "@/lib/motion";

const TABS = ["Projects", "Chat", "Members", "History", "Settings"] as const;
type Tab = (typeof TABS)[number];
const tabFromUrl = (): Tab => {
  const t = new URLSearchParams(window.location.search).get("tab")?.toLowerCase();
  return TABS.find((x) => x.toLowerCase() === t) ?? "Projects";
};

export default function OrgPage() {
  const { id } = useParams<{ id: string }>();
  const orgId = Number(id);
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const confirm = useConfirm();
  const [org, setOrg] = useState<OrgDetail | null>(null);
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [all, setAll] = useState<Project[]>([]);
  const [tab, setTabState] = useState<Tab>("Projects");
  useEffect(() => { setTabState(tabFromUrl()); }, [orgId]);
  const setTab = (t: Tab) => {
    setTabState(t);
    const url = new URL(window.location.href);
    if (t === "Projects") url.searchParams.delete("tab"); else url.searchParams.set("tab", t.toLowerCase());
    window.history.replaceState(window.history.state, "", url);
  };
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const actions = useProjectActions(all, setAll);

  useEffect(() => {
    if (!authLoading && !user) router.push("/login");
  }, [authLoading, user, router]);

  useEffect(() => {
    if (!user) return;
    Promise.all([api.get<OrgDetail>(`/api/orgs/${orgId}`), api.get<Project[]>("/api/projects/"), api.get<Org[]>("/api/orgs/")])
      .then(([o, p, os]) => { setOrg(o.data); setAll(p.data); setOrgs(os.data); })
      .catch((err) => setError(errMsg(err, "Organization not found.")));
  }, [user, orgId]);

  if (authLoading || !user) return null;
  if (error) {
    return (
      <div className="roomy min-h-screen flex flex-col items-center justify-center gap-6 text-center px-6">
        <p className="text-[20px] font-semibold">{error}</p>
        <Link href="/" className="btn-secondary"><ArrowLeft size={17} /> Back to projects</Link>
      </div>
    );
  }
  if (!org) {
    return <div className="min-h-screen flex items-center justify-center text-[14px] text-editor-muted"><span className="appear-late"><Spinner label="Loading" /></span></div>;
  }

  const canManage = ORG_RANK[org.role] >= ORG_RANK.admin;
  const projects = all.filter((p) => p.org?.id === org.id);

  const leave = async () => {
    if (!(await confirm({ title: `Leave ${org.name}?`, body: "You lose access to its projects. Projects you own here go back to your personal space.", confirmLabel: "Leave", danger: true }))) return;
    try {
      await api.delete(`/api/orgs/${org.id}/members/${user.id}`);
      toast.success(`You left ${org.name}`);
      router.replace("/");
    } catch (err) { toast.error(errMsg(err, "Could not leave.")); }
  };

  return (
    <div className="roomy min-h-screen">
      <TopBar>
        <Link href="/" className="btn-ghost"><ArrowLeft size={17} /> Projects</Link>
      </TopBar>

      <header className="relative border-b border-editor-border overflow-hidden">
        <div aria-hidden className="absolute inset-0"
          style={{ maskImage: "linear-gradient(90deg, transparent, black 45%, black)", WebkitMaskImage: "linear-gradient(90deg, transparent, black 45%, black)" }}>
          <GlyphField intensity={0.7} cell={15} />
        </div>
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: EASE_OUT }}
          className="relative max-w-7xl mx-auto px-5 sm:px-8 pt-14 pb-0">
          <div className="flex flex-wrap items-end justify-between gap-8">
            <div className="flex items-center gap-5 min-w-0">
              {canManage ? (
                <AvatarUpload<{ avatar_v: number }> endpoint={`/api/orgs/${org.id}/avatar`} hasImage={!!org.avatar_v} rounded="rounded-[21px]"
                  label="Change organization picture" onChange={(d) => setOrg({ ...org, avatar_v: d.avatar_v })}>
                  <OrgAvatar org={org} size={80} />
                </AvatarUpload>
              ) : <OrgAvatar org={org} size={80} />}
              <div className="min-w-0">
                <h1 className="text-[36px] sm:text-[48px] font-semibold tracking-[-0.04em] leading-none truncate">{org.name}</h1>
                <p className="mt-3 text-[17px] text-editor-muted">
                  <span className="chip capitalize mr-2 align-middle">{org.role}</span>
                  {org.member_count} member{org.member_count === 1 ? "" : "s"} · {projects.length} project{projects.length === 1 ? "" : "s"}
                </p>
              </div>
            </div>
            <button onClick={() => setCreating(true)} className="btn-primary"><Plus size={18} /> New project</button>
          </div>
          {org.description && <p className="mt-6 max-w-2xl text-[17px] leading-relaxed text-[#bdbdbd]">{org.description}</p>}
          <nav role="tablist" className="mt-10 flex gap-1 overflow-x-auto no-scrollbar -mx-2 px-2">
            {TABS.map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
                className={`relative shrink-0 h-12 px-4 text-[16px] font-medium transition-colors duration-150 ${tab === t ? "text-editor-text" : "text-editor-muted hover:text-editor-text"}`}>
                {t}
                {tab === t && <motion.span layoutId="org-tab" transition={layoutSpring} className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-white" />}
              </button>
            ))}
          </nav>
        </motion.div>
      </header>

      <main className="max-w-7xl mx-auto px-5 sm:px-8 pt-10 pb-24">
        <div key={tab} className="fade-swap">
            {tab === "Projects" && (projects.length === 0 ? (
              <div className="card border-dashed px-6 py-16 text-center">
                <Building2 size={36} className="mx-auto text-editor-faint" />
                <p className="mt-5 text-[20px] font-semibold tracking-tight">No projects in {org.name} yet</p>
                <p className="mt-2 text-[16px] text-editor-muted">Create one here, or move a project in from its menu on the dashboard.</p>
                <button onClick={() => setCreating(true)} className="btn-primary mt-6"><Plus size={18} /> New project</button>
              </div>
            ) : (
              <ProjectBoard projects={projects} actions={{ ...actions, orgs }} onReorder={actions.onReorder} />
            ))}
            {tab === "Chat" && <OrgChat org={org} me={user} />}
            {tab === "Members" && <OrgMembers org={org} setOrg={setOrg} me={user.id} />}
            {tab === "History" && <OrgHistory orgId={org.id} />}
            {tab === "Settings" && (canManage
              ? <Settings org={org} setOrg={setOrg} onLeave={leave} />
              : (
                <section className="card p-6 max-w-2xl">
                  <h2 className="text-[20px] font-semibold">Leave organization</h2>
                  <p className="mt-2 text-[16px] text-editor-muted">You lose access to its projects. Projects you own here go back to your personal space.</p>
                  <button onClick={leave} className="btn-secondary mt-5 hover:!text-editor-red"><DoorOpen size={17} /> Leave {org.name}</button>
                </section>
              ))}
        </div>
      </main>

      <AnimatePresence>
        {creating && (
          <CreateProjectModal key="new" orgs={orgs} defaultOrgId={org.id} onClose={() => setCreating(false)}
            onCreated={(p) => { setAll((prev) => [p, ...prev]); setCreating(false); toast.success(`${p.name} created`); }} />
        )}
      </AnimatePresence>
    </div>
  );
}

const EVENT_TEXT: Record<string, (e: OrgEvent) => string> = {
  org_created: () => "created the organization",
  org_updated: () => "updated the name or description",
  avatar_changed: () => "changed the organization picture",
  member_added: (e) => `added ${e.target?.username ?? "someone"} as ${e.detail || "member"}`,
  member_removed: (e) => `removed ${e.target?.username ?? "someone"}`,
  member_left: () => "left the organization",
  role_changed: (e) => `changed ${e.target?.username ?? "someone"}'s role: ${e.detail}`,
  muted: (e) => `muted ${e.target?.username ?? "someone"} for ${e.detail}`,
  unmuted: (e) => `unmuted ${e.target?.username ?? "someone"}`,
  banned: (e) => `banned ${e.target?.username ?? "someone"}`,
  unbanned: (e) => `lifted the ban on ${e.target?.username ?? "someone"}`,
  ownership_transferred: (e) => `handed ownership to ${e.target?.username ?? "someone"}`,
};
const HISTORY_PAGE = 50;

const historyCache = new Map<number, OrgEvent[]>();

function OrgHistory({ orgId }: { orgId: number }) {
  const [events, setEvents] = useState<OrgEvent[] | null>(() => historyCache.get(orgId) ?? null);
  const [fresh] = useState(() => !historyCache.has(orgId));
  const [more, setMore] = useState(false);
  const load = (before?: number) =>
    api.get<OrgEvent[]>(`/api/orgs/${orgId}/events`, { params: { limit: HISTORY_PAGE, before_id: before } })
      .then((r) => {
        setEvents((prev) => {
          const next = before ? [...(prev ?? []), ...r.data] : r.data;
          if (!before) historyCache.set(orgId, next);
          return next;
        });
        setMore(r.data.length === HISTORY_PAGE);
      })
      .catch((err) => toast.error(errMsg(err, "Could not load the history.")));
  useEffect(() => { load(); }, [orgId]);

  if (!events) return <div className="max-w-3xl space-y-3">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-14" />)}</div>;
  if (events.length === 0) {
    return <div className="fade-swap card border-dashed px-6 py-14 text-center max-w-3xl"><History size={32} className="mx-auto text-editor-faint" /><p className="mt-4 text-[17px] text-editor-muted">Nothing has happened yet.</p></div>;
  }
  return (
    <div className="max-w-3xl fade-swap">
      <ol className="relative border-l border-editor-border ml-5">
        {events.map((e, i) => (
          <li key={e.id} className={`relative pl-8 py-3 ${fresh || i >= HISTORY_PAGE ? "item-in" : ""}`}
            style={fresh && i < HISTORY_PAGE ? { animationDelay: `${Math.min(i, 6) * 25}ms` } : undefined}>
            <span className="absolute -left-[17px] top-3"><Avatar user={e.actor} size={32} /></span>
            <p className="text-[15.5px] leading-snug"><span className="font-semibold">{e.actor.username}</span> <span className="text-[#cfcfcf]">{(EVENT_TEXT[e.kind] ?? (() => e.kind.replace(/_/g, " ")))(e)}</span></p>
            <p className="mt-0.5 text-[13px] text-editor-faint" title={utc(e.created_at).toLocaleString("en-GB")}>{timeAgo(e.created_at)}</p>
          </li>
        ))}
      </ol>
      {more && <button onClick={() => load(events[events.length - 1].id)} className="btn-ghost mt-4">Show older</button>}
    </div>
  );
}

function Settings({ org, setOrg, onLeave }: { org: OrgDetail; setOrg: (o: OrgDetail) => void; onLeave: () => void }) {
  const router = useRouter();
  const confirm = useConfirm();
  const [name, setName] = useState(org.name);
  const [description, setDescription] = useState(org.description);
  const [busy, setBusy] = useState(false);
  const dirty = name.trim() !== org.name || description.trim() !== org.description;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try { setOrg((await api.patch<OrgDetail>(`/api/orgs/${org.id}`, { name: name.trim(), description })).data); toast.success("Saved"); }
    catch (err) { toast.error(errMsg(err, "Could not save.")); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!(await confirm({ title: `Delete ${org.name}?`, body: "Projects are kept and go back to their owners; members lose the access the organization gave them. This cannot be undone.", confirmLabel: "Delete", danger: true }))) return;
    try { await api.delete(`/api/orgs/${org.id}`); toast.success(`${org.name} deleted`); router.replace("/"); }
    catch (err) { toast.error(errMsg(err, "Could not delete.")); }
  };

  return (
    <div className="max-w-2xl space-y-8">
      <form onSubmit={save} className="card p-6 flex flex-col gap-2">
        <h2 className="text-[20px] font-semibold mb-3">General</h2>
        <label htmlFor="org-name" className="text-[15px] font-medium">Name</label>
        <input id="org-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} className="field h-12" />
        <label htmlFor="org-desc" className="mt-3 text-[15px] font-medium">Description</label>
        <textarea id="org-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} rows={3} className="field !h-auto py-3 resize-none" />
        <AnimatePresence>
          {dirty && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={smooth}
              className="flex justify-end gap-2 overflow-hidden">
              <button type="button" onClick={() => { setName(org.name); setDescription(org.description); }} className="btn-ghost mt-4">Reset</button>
              <button disabled={busy || name.trim().length < 2} className="btn-primary mt-4">Save changes</button>
            </motion.div>
          )}
        </AnimatePresence>
      </form>
      <section className="card p-6 border-editor-red/30">
        <h2 className="text-[20px] font-semibold">{org.role === "owner" ? "Delete organization" : "Leave organization"}</h2>
        <p className="mt-2 text-[16px] text-editor-muted leading-relaxed">
          {org.role === "owner"
            ? "Projects are kept and go back to their owners. Members lose the access the organization gave them."
            : "You lose access to its projects. Projects you own here go back to your personal space."}
        </p>
        {org.role === "owner"
          ? <button onClick={remove} className="btn-danger mt-5"><Trash2 size={17} /> Delete {org.name}</button>
          : <button onClick={onLeave} className="btn-secondary mt-5 hover:!text-editor-red"><DoorOpen size={17} /> Leave {org.name}</button>}
      </section>
    </div>
  );
}
