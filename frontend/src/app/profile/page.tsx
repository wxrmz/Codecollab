"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Building2, ChevronRight, FolderGit2, GitMerge, LogOut, MessageSquare, MessagesSquare, Pencil, Pin, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Avatar, TopBar } from "@/components/ui/Chrome";
import OrgAvatar from "@/components/ui/OrgAvatar";
import AvatarUpload from "@/components/AvatarUpload";
import ActivityMap from "@/components/ActivityMap";
import { timeAgo } from "@/lib/format";
import GlyphField from "@/components/ui/GlyphField";
import { useAuth } from "@/context/AuthContext";
import api, { errMsg } from "@/lib/api";
import { Org, Profile, Project, User } from "@/types";
import { EASE_OUT, quick } from "@/lib/motion";

const rise = (i: number) => ({
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.4, ease: EASE_OUT, delay: 0.05 * Math.min(i, 5) },
});

function ProjectRows({ list, fmt }: { list: Project[]; fmt: (d: string) => string }) {
  return (
    <ul className="card divide-y divide-editor-border overflow-hidden">
      {list.map((p, i) => (
        <motion.li key={p.id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3, ease: EASE_OUT, delay: 0.15 + 0.03 * Math.min(i, 10) }}>
          <Link href={`/projects/${p.id}`}
            className="flex items-center gap-4 px-5 h-16 text-[15.5px] hover:bg-editor-surface transition-colors group">
            <span className="inline-flex w-10 h-10 items-center justify-center rounded-xl border border-editor-border-strong bg-editor-surface"><FolderGit2 size={18} /></span>
            <span className="flex-1 min-w-0 truncate font-medium">{p.name}</span>
            {p.org && <span className="chip hidden md:inline-flex max-w-[12rem]"><Building2 size={13} className="shrink-0" /><span className="truncate">{p.org.name}</span></span>}
            <span className="chip capitalize">{p.role}</span>
            <span className="text-editor-muted tabular-nums hidden sm:inline">{fmt(p.created_at)}</span>
            <ChevronRight size={18} className="text-editor-faint group-hover:text-editor-text group-hover:translate-x-0.5 transition-[color,transform] duration-200" />
          </Link>
        </motion.li>
      ))}
    </ul>
  );
}

export default function ProfilePage() {
  const { user, logout, login, loading: authLoading } = useAuth();
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loadingProjects, setLoadingProjects] = useState(true);

  useEffect(() => {
    if (!authLoading && !user) router.push("/login");
  }, [authLoading, user, router]);

  useEffect(() => {
    if (!user) return;
    api.get<Profile>("/api/users/me/profile").then((r) => setProfile(r.data)).catch(() => {});
    Promise.all([api.get<Project[]>("/api/projects/"), api.get<Org[]>("/api/orgs/")])
      .then(([p, o]) => { setProjects(p.data); setOrgs(o.data); })
      .catch(() => setProjects([]))
      .finally(() => setLoadingProjects(false));
  }, [user?.id]);

  if (authLoading || !user) return null;

  const handleLogout = async () => {
    await logout();
    router.push("/");
  };

  const pinned = projects.filter((p) => p.pinned);
  const fmt = (d: string, month: "short" | "long" = "short") =>
    new Date(d).toLocaleDateString("en-GB", { day: "numeric", month, year: "numeric" });

  return (
    <div className="roomy min-h-screen">
      <TopBar width="max-w-5xl">
        <Link href="/" className="btn-ghost"><ArrowLeft size={17} /> Projects</Link>
        <button onClick={handleLogout} className="icon-btn" title="Sign out" aria-label="Sign out"><LogOut size={18} /></button>
      </TopBar>

      <main className="max-w-5xl mx-auto px-5 sm:px-8 py-14">
        <motion.div {...rise(0)} className="card overflow-hidden mb-6">
          <div aria-hidden className="h-44 border-b border-editor-border bg-editor-bg relative">
            <GlyphField intensity={0.9} cell={15} />
            <div className="absolute inset-0 bg-gradient-to-t from-editor-panel/80 to-transparent" />
          </div>
          <div className="relative px-6 sm:px-8 pb-8 -mt-14">
            <div className="flex flex-wrap items-end justify-between gap-5">
              <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.45, ease: EASE_OUT, delay: 0.1 }}
                className="rounded-full border-4 border-editor-panel bg-editor-panel">
                <AvatarUpload<User> endpoint="/api/users/me/avatar" hasImage={!!user.avatar_v} onChange={(u) => login(u)} label="Change your picture">
                  <Avatar user={user} size={112} />
                </AvatarUpload>
              </motion.div>
              <p className="text-[14.5px] text-editor-muted pb-2">Member since {fmt(user.created_at, "long")}</p>
            </div>
            <h1 className="mt-4 text-[34px] font-semibold tracking-[-0.03em] truncate">{user.username}</h1>
            <p className="mt-1 text-[16px] text-editor-muted truncate">{user.email}</p>
            <Bio user={user} onSaved={login} />
          </div>
        </motion.div>

        <motion.dl {...rise(1)} className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
          {([
            [FolderGit2, "Projects", profile?.totals.projects],
            [GitMerge, "Merged", profile?.totals.changes_merged],
            [ShieldCheck, "Reviews", profile?.totals.reviews],
            [MessageSquare, "Comments", profile?.totals.comments],
            [MessagesSquare, "Messages", profile?.totals.messages],
          ] as const).map(([Icon, k, v]) => (
            <div key={k} className="card px-5 py-4">
              <dt className="flex items-center gap-2 text-[14px] text-editor-muted whitespace-nowrap"><Icon size={15} /> {k}</dt>
              <dd className="mt-1.5 text-[28px] font-semibold tabular-nums">{v ?? "–"}</dd>
            </div>
          ))}
        </motion.dl>

        <motion.section {...rise(2)} className="card p-6 sm:p-7 mb-6" aria-label="Activity">
          {profile ? <div className="fade-swap"><ActivityMap days={profile.days} /></div> : <div className="skeleton h-36" />}
        </motion.section>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-start mb-12">
          <motion.section {...rise(3)} className="card p-6 sm:p-7">
            <h2 className="text-[18px] font-semibold tracking-tight mb-5">Languages</h2>
            {!profile ? <div className="skeleton h-24" /> : <div className="fade-swap"><Languages list={profile.languages} /></div>}
          </motion.section>
          <motion.section {...rise(4)} className="card p-6 sm:p-7">
            <h2 className="text-[18px] font-semibold tracking-tight mb-5">Recent activity</h2>
            {!profile ? <div className="skeleton h-24" /> : profile.recent.length === 0 ? (
              <p className="fade-swap text-[15px] text-editor-muted">Nothing yet. Open a project and start editing: your work shows up here.</p>
            ) : (
              <ol className="relative border-l border-editor-border ml-1.5 space-y-4">
                {profile.recent.map((a, i) => (
                  <li key={i} className="item-in relative pl-5" style={{ animationDelay: `${Math.min(i, 10) * 30}ms` }}>
                    <span aria-hidden className="absolute -left-[4.5px] top-2 w-2 h-2 rounded-full bg-editor-muted" />
                    <p className="text-[15px] leading-snug text-[#d4d4d4] break-words">{a.summary}</p>
                    <p className="mt-0.5 text-[13px] text-editor-faint">
                      <Link href={`/projects/${a.project_id}`} className="hover:text-editor-text">{a.project_name}</Link> · {timeAgo(a.created_at)}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </motion.section>
        </div>

        {loadingProjects ? (
          <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-16" />)}</div>
        ) : (
          <div className="space-y-12">
            {orgs.length > 0 && (
              <motion.section {...rise(5)}>
                <h2 className="text-[20px] font-semibold tracking-tight mb-4">Organizations <span className="text-editor-faint font-normal tabular-nums">{orgs.length}</span></h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  {orgs.map((o) => (
                    <Link key={o.id} href={`/orgs/${o.id}`} className="lift card p-5 flex items-center gap-4 hover:border-editor-border-strong hover:bg-[#1f1f1f]">
                      <OrgAvatar org={o} size={48} />
                      <span className="flex-1 min-w-0">
                        <span className="block text-[17px] font-semibold truncate">{o.name}</span>
                        <span className="block text-[14.5px] text-editor-muted">{o.member_count} member{o.member_count === 1 ? "" : "s"} · {o.project_count} project{o.project_count === 1 ? "" : "s"}</span>
                      </span>
                      <span className="chip capitalize">{o.role}</span>
                    </Link>
                  ))}
                </div>
              </motion.section>
            )}
            {pinned.length > 0 && (
              <motion.section {...rise(6)}>
                <h2 className="text-[20px] font-semibold tracking-tight mb-4 flex items-center gap-2"><Pin size={18} /> Pinned</h2>
                <ProjectRows list={pinned} fmt={fmt} />
              </motion.section>
            )}
            <motion.section {...rise(7)}>
              <h2 className="text-[20px] font-semibold tracking-tight mb-4">All projects <span className="text-editor-faint font-normal tabular-nums">{projects.length}</span></h2>
              {projects.length === 0 ? (
                <p className="card border-dashed py-12 text-center text-[15px] text-editor-muted">
                  No projects yet. <Link href="/" className="text-editor-text underline underline-offset-4 decoration-editor-faint">Create your first one</Link>
                </p>
              ) : <ProjectRows list={projects} fmt={fmt} />}
            </motion.section>
          </div>
        )}
      </main>
    </div>
  );
}

const SHADES = ["#f5f5f5", "#c4c4c4", "#949494", "#6e6e6e", "#4e4e4e", "#363636"];

function Languages({ list }: { list: Profile["languages"] }) {
  const total = list.reduce((n, l) => n + l.files, 0);
  if (!total) return <p className="text-[15px] text-editor-muted">No code files yet.</p>;
  return (
    <div>
      <div className="flex h-3 rounded-full overflow-hidden gap-[2px]" role="img" aria-label={list.map((l) => `${l.name} ${Math.round((l.files / total) * 100)}%`).join(", ")}>
        {list.map((l, i) => (
          <motion.span key={l.name} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.6, ease: EASE_OUT, delay: 0.25 + i * 0.05 }}
            className="h-full origin-left" style={{ width: `${(l.files / total) * 100}%`, background: SHADES[i] }} />
        ))}
      </div>
      <ul className="mt-5 space-y-2.5">
        {list.map((l, i) => (
          <li key={l.name} className="flex items-center gap-3 text-[15px]">
            <span aria-hidden className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: SHADES[i] }} />
            <span className="flex-1 truncate">{l.name}</span>
            <span className="text-editor-muted tabular-nums">{Math.round((l.files / total) * 100)}%</span>
            <span className="text-editor-faint tabular-nums w-16 text-right">{l.files} file{l.files === 1 ? "" : "s"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Bio({ user, onSaved }: { user: User; onSaved: (u: User) => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(user.bio ?? "");
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (editing) ref.current?.focus(); }, [editing]);

  const save = async () => {
    setBusy(true);
    try { onSaved((await api.patch<User>("/api/users/me", { bio: text })).data); setEditing(false); toast.success("Saved"); }
    catch (err) { toast.error(errMsg(err, "Could not save.")); } finally { setBusy(false); }
  };
  const cancel = () => { setText(user.bio ?? ""); setEditing(false); };

  return (
    <div className="mt-5 max-w-2xl">
      <AnimatePresence mode="wait" initial={false}>
        {editing ? (
          <motion.div key="edit" initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={quick}>
            <textarea ref={ref} value={text} onChange={(e) => setText(e.target.value)} maxLength={300} rows={3} aria-label="About you"
              placeholder="What you build, what you're learning, what to ask you about."
              onKeyDown={(e) => {
                if (e.key === "Escape") { e.preventDefault(); cancel(); }
                if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); save(); }
              }}
              className="field !h-auto py-3 resize-none text-[16px]" />
            <div className="mt-2 flex items-center gap-2">
              <span className="text-[13px] text-editor-faint tabular-nums mr-auto">{text.length}/300</span>
              <button onClick={cancel} className="btn-ghost">Cancel</button>
              <button onClick={save} disabled={busy} className="btn-primary">Save</button>
            </div>
          </motion.div>
        ) : (
          <motion.button key="view" initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={quick}
            onClick={() => setEditing(true)} className="group w-full text-left rounded-lg -mx-2 px-2 py-1.5 hover:bg-white/[0.03] transition-colors">
            {user.bio
              ? <span className="text-[16.5px] leading-relaxed text-[#d4d4d4] whitespace-pre-line">{user.bio}</span>
              : <span className="text-[16px] text-editor-faint">Add a line about yourself</span>}
            <Pencil size={14} className="inline ml-2 text-editor-faint opacity-0 group-hover:opacity-100 transition-opacity" aria-label="Edit" />
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}
