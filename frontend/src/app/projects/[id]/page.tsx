"use client";

import { AnimatePresence, motion } from "motion/react";
import { layoutSpring, smooth } from "@/lib/motion";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import axios from "axios";
import { toast } from "sonner";
import {
  Activity as ActivityIcon, ArrowLeft, Check, ChevronRight, Eye, FileCode2, Files, FolderX, GitMerge, GitPullRequestArrow,
  History, MessageCircle, MessageSquareText, Play, ScanSearch, Search, Square, TerminalSquare, UserPlus, X,
} from "lucide-react";
import { Mark } from "@/components/ui/Chrome";
import api, { errMsg } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useProjectSocket } from "@/hooks/useSocket";
import FileList from "@/components/FileList";
import CodeEditor, { CodeEditorHandle, languageOf, runLanguage, SaveStatus, SyncStatus } from "@/components/CodeEditor";
import CommentPanel, { Avatar } from "@/components/CommentPanel";
import AnalysisPanel from "@/components/AnalysisPanel";
import SnapshotsPanel from "@/components/SnapshotsPanel";
import ReviewPanel, { STATUS } from "@/components/ReviewPanel";
import ShareDialog from "@/components/ShareDialog";
import QuickOpen from "@/components/QuickOpen";
import SearchPanel from "@/components/SearchPanel";
import SharedTerminal, { SharedTerminalHandle } from "@/components/SharedTerminal";
import ChatPanel from "@/components/ChatPanel";
import ActivityPanel from "@/components/ActivityPanel";
import ChangesPanel from "@/components/ChangesPanel";
import NotificationBell, { notificationHref } from "@/components/NotificationBell";
import ExportMenu from "@/components/ExportMenu";
import {
  Activity, AnalysisResult, atLeast, ChatMessage, Comment, FileItem, PresenceUser, Project, ProjectPresenceUser,
  TerminalState, UserRef,
} from "@/types";

type RightTab = "comments" | "analysis" | "history" | "review" | "chat" | "changes" | "activity";
const RIGHT_TABS = new Set<string>(["comments", "analysis", "history", "review", "chat", "changes", "activity"]);
type TermInfo = Omit<TerminalState, "output">;

const SAVE_LABEL: Record<SaveStatus, [React.ReactNode, string]> = {
  saved: [<><Check size={13} /> Saved</>, "text-editor-faint"],
  saving: ["Saving…", "text-editor-muted"],
  unsaved: [<><span className="w-1.5 h-1.5 rounded-full bg-current" /> Unsaved</>, "text-editor-yellow"],
  error: ["Not saved", "text-editor-red"],
};

export default function ProjectPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const projectId = Number(params.id);

  const [project, setProject] = useState<Project | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [tabs, setTabs] = useState<number[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [analysis, setAnalysis] = useState<AnalysisResult[]>([]);
  const [analysing, setAnalysing] = useState(false);
  const [analysedOnce, setAnalysedOnce] = useState(false);
  const [selectedLine, setSelectedLine] = useState<number | null>(null);
  const [presence, setPresence] = useState<PresenceUser[]>([]);
  const [people, setPeople] = useState<ProjectPresenceUser[]>([]);
  const [following, setFollowing] = useState<UserRef | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [chatMore, setChatMore] = useState(false);
  const [chatUnread, setChatUnread] = useState(0);
  const [activity, setActivity] = useState<Activity[] | null>(null);
  const [changesVersion, setChangesVersion] = useState(0);
  const [openChange, setOpenChange] = useState<number | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("connecting");
  const [rightTab, setRightTab] = useState<RightTab>("comments");
  const [leftMode, setLeftMode] = useState<"files" | "search">("files");
  const [showShare, setShowShare] = useState(false);
  const [showQuickOpen, setShowQuickOpen] = useState(false);

  const [showTerminal, setShowTerminal] = useState(false);
  const [terminalHeight, setTerminalHeight] = useState(240);
  const [term, setTerm] = useState<TermInfo | null>(null);
  const [starting, setStarting] = useState(false);
  const termRef = useRef<SharedTerminalHandle>(null);
  const termSeq = useRef(0);
  const termRunning = useRef(false);

  const editorRef = useRef<CodeEditorHandle>(null);
  const pendingReveal = useRef<number | null>(null);
  const pendingScroll = useRef<number | null>(null);
  const followingRef = useRef(following);
  followingRef.current = following;
  const rightTabRef = useRef(rightTab);
  rightTabRef.current = rightTab;
  const analysisTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const role = project?.role;
  const canEdit = atLeast(role, "editor");
  const canReview = atLeast(role, "reviewer");
  const activeFile = files.find((f) => f.id === activeId) ?? null;
  const runLang = activeFile ? runLanguage(activeFile.name) : null;
  const running = !!term?.running || starting;

  useEffect(() => {
    if (!authLoading && !user) router.replace("/login");
  }, [authLoading, user, router]);

  const loadFiles = useCallback(async () => {
    const r = await api.get<FileItem[]>(`/api/files/project/${projectId}`);
    setFiles(r.data);
    const ids = new Set(r.data.map((f) => f.id));
    setTabs((t) => t.filter((id) => ids.has(id)));
    setActiveId((a) => (a !== null && ids.has(a) ? a : null));
  }, [projectId]);

  const loadProject = useCallback(() => {
    api.get<Project>(`/api/projects/${projectId}`).then((r) => setProject(r.data)).catch((e) => {
      if (axios.isAxiosError(e) && (e.response?.status === 404 || e.response?.status === 422)) setNotFound(true);
      else toast.error(errMsg(e, "Could not load the project."));
    });
  }, [projectId]);

  useEffect(() => {
    if (!user) return;
    if (!Number.isInteger(projectId) || projectId <= 0) { setNotFound(true); return; }
    loadProject();
    loadFiles().catch(() => {});
  }, [user, projectId, loadProject, loadFiles]);

  useEffect(() => {
    setComments([]); setAnalysis([]); setAnalysedOnce(false); setSelectedLine(null); setPresence([]);
    if (activeId === null) return;
    let stale = false;
    Promise.all([
      api.get<Comment[]>(`/api/comments/${activeId}`),
      api.get<AnalysisResult[]>(`/api/analysis/${activeId}`),
    ]).then(([c, a]) => {
      if (stale) return;
      setComments(c.data);
      setAnalysis(a.data);
      setAnalysedOnce(a.data.length > 0);
    }).catch((e) => toast.error(errMsg(e, "Could not load comments.")));
    return () => { stale = true; };
  }, [activeId]);

  const upsertComment = useCallback((c: Comment) => {
    if (c.file_id !== activeIdRef.current) return;
    setComments((prev) => prev.some((x) => x.id === c.id) ? prev.map((x) => (x.id === c.id ? c : x)) : [...prev, c]);
  }, []);
  const removeComment = useCallback((id: number) => {
    setComments((prev) => prev.filter((x) => x.id !== id && x.parent_id !== id));
  }, []);
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;

  const loadChat = useCallback(async (before?: number) => {
    const r = await api.get<ChatMessage[]>(`/api/projects/${projectId}/chat`, { params: { limit: 50, before_id: before } });
    setChat((prev) => (before ? [...r.data, ...prev] : r.data));
    setChatMore(r.data.length === 50);
  }, [projectId]);

  const loadTerminal = useCallback(async () => {
    const r = await api.get<TerminalState>(`/api/projects/${projectId}/terminal`);
    const { output, ...info } = r.data;
    termRef.current?.reset(output);
    termSeq.current = r.data.seq;
    termRunning.current = r.data.running;
    setTerm(info);
  }, [projectId]);

  useEffect(() => {
    if (!user || !(projectId > 0)) return;
    loadChat().catch(() => {});
    api.get<TerminalState>(`/api/projects/${projectId}/terminal`).then((r) => {
      const { output: _output, ...info } = r.data;
      termSeq.current = r.data.seq;
      termRunning.current = r.data.running;
      setTerm(info);
    }).catch(() => {});
  }, [user, projectId, loadChat]);

  useEffect(() => { if (showTerminal && user) loadTerminal().catch(() => {}); }, [showTerminal, user, loadTerminal]);

  useEffect(() => {
    if (rightTab === "chat") setChatUnread(0);
    if (rightTab === "activity" && activity === null) {
      api.get<Activity[]>(`/api/projects/${projectId}/activity`).then((r) => setActivity(r.data)).catch(() => setActivity([]));
    }
  }, [rightTab, activity, projectId]);

  const { emitViewport, emitTermInput } = useProjectSocket(!!user, projectId, activeId, {
    onPresence: setPresence,
    onProjectPresence: (users) => {
      setPeople(users);
      const f = followingRef.current;
      if (f && !users.some((u) => u.user_id === f.id)) { setFollowing(null); toast(`${f.username} left the project`); }
    },
    onCommentCreated: upsertComment,
    onCommentUpdated: upsertComment,
    onCommentDeleted: removeComment,
    onFilesChanged: () => { loadFiles().catch(() => {}); },
    onNotification: (n) => {
      const href = notificationHref(n);
      toast(`${n.actor.username} ${n.kind === "mention" ? "mentioned you" : n.kind === "reply" ? "replied" : n.kind === "chat_mention" ? "mentioned you in chat" : n.text}`, {
        description: n.kind === "mention" || n.kind === "reply" || n.kind === "chat_mention" ? n.text.slice(0, 140) : n.project_name,
        action: { label: "Open", onClick: () => navigate(href) },
      });
    },
    onChatMessage: (m) => {
      setChat((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
      if (rightTabRef.current !== "chat" && m.author.id !== user?.id) setChatUnread((n) => n + 1);
    },
    onActivity: (a) => setActivity((prev) => (prev && !prev.some((x) => x.id === a.id) ? [a, ...prev] : prev)),
    onChangesChanged: () => setChangesVersion((v) => v + 1),
    onTermOutput: ({ data, seq }) => {
      if (seq <= termSeq.current) return;
      termSeq.current = seq;
      termRef.current?.write(data);
    },
    onTermState: (st) => {
      if (st.running && !termRunning.current) {
        termRef.current?.reset("");
        setShowTerminal(true);
      }
      termRunning.current = st.running;
      setTerm(st);
    },
    onViewport: (v) => {
      const f = followingRef.current;
      if (!f || v.user_id !== f.id) return;
      if (v.file_id !== activeIdRef.current) { pendingScroll.current = v.top; openFile(v.file_id); }
      else editorRef.current?.scrollToLine(v.top);
    },
  });

  const openFile = useCallback((f: FileItem | number, line?: number) => {
    const id = typeof f === "number" ? f : f.id;
    setTabs((t) => (t.includes(id) ? t : [...t, id]));
    setActiveId(id);
    setShowQuickOpen(false);
    if (line) {
      pendingReveal.current = line;
      setSelectedLine(line);
      setRightTab("comments");
    }
  }, []);

  useEffect(() => {
    if (syncStatus !== "synced") return;
    if (pendingReveal.current) {
      editorRef.current?.revealLine(pendingReveal.current);
      setSelectedLine(pendingReveal.current);
      pendingReveal.current = null;
    }
    if (pendingScroll.current) {
      editorRef.current?.scrollToLine(pendingScroll.current);
      pendingScroll.current = null;
    }
  }, [syncStatus, activeId]);

  const applyLink = useCallback((search: string) => {
    const q = new URLSearchParams(search);
    const file = Number(q.get("file")), line = Number(q.get("line")), change = Number(q.get("change"));
    const tab = q.get("tab");
    if (file > 0) openFile(file, line > 0 ? line : undefined);
    if (change > 0) { setRightTab("changes"); setOpenChange(change); }
    if (tab && RIGHT_TABS.has(tab)) setRightTab(tab as RightTab);
  }, [openFile]);

  const navigate = useCallback((href: string) => {
    const [path, search = ""] = href.split("?");
    if (path === `/projects/${projectId}`) applyLink(search); else router.push(href);
  }, [projectId, applyLink, router]);

  useEffect(() => {
    if (!user || !project) return;
    const search = window.location.search;
    if (search) { applyLink(search); window.history.replaceState(null, "", window.location.pathname); }
  }, [user, project, applyLink]);

  const follow = (p: ProjectPresenceUser) => {
    if (p.user_id === user?.id) return;
    if (following?.id === p.user_id) { setFollowing(null); return; }
    setFollowing({ id: p.user_id, username: p.username });
    if (p.file_id !== null && p.file_id !== activeId) openFile(p.file_id);
    toast(`Following ${p.username}`, { description: "Press Esc or Stop to stop." });
  };

  const closeTab = (id: number) => {
    setTabs((t) => {
      const next = t.filter((x) => x !== id);
      if (id === activeId) setActiveId(next[Math.max(0, t.indexOf(id) - 1)] ?? null);
      return next;
    });
  };

  const onCreated = (f: FileItem) => {
    setFiles((prev) => [...prev.filter((x) => x.id !== f.id), f].sort((a, b) => a.name.localeCompare(b.name)));
    openFile(f);
  };
  const onDeleted = (id: number) => {
    setFiles((prev) => prev.filter((f) => f.id !== id));
    closeTab(id);
  };
  const onRenamed = (f: FileItem) => setFiles((prev) => prev.map((x) => (x.id === f.id ? f : x)).sort((a, b) => a.name.localeCompare(b.name)));
  const onZipUploaded = (created: FileItem[]) => {
    loadFiles().catch(() => {});
    if (created[0]) openFile(created[0]);
  };

  const runAnalysis = useCallback(async (silent = false) => {
    const id = activeIdRef.current;
    if (id === null) return;
    setAnalysing(true);
    try {
      const r = await api.post<AnalysisResult[]>(`/api/analysis/${id}`);
      if (activeIdRef.current === id) { setAnalysis(r.data); setAnalysedOnce(true); }
    } catch (e) {
      if (!silent) toast.error(errMsg(e, "Analysis failed."));
    } finally {
      setAnalysing(false);
    }
  }, []);

  const onSaved = useCallback((fileId: number) => {
    if (!canReview || fileId !== activeIdRef.current) return;
    clearTimeout(analysisTimer.current);
    analysisTimer.current = setTimeout(() => runAnalysis(true), 800);
  }, [canReview, runAnalysis]);

  const run = useCallback(async () => {
    if (!activeFile || !runLanguage(activeFile.name) || !canEdit || running) return;
    setShowTerminal(true);
    setStarting(true);
    try {
      await editorRef.current?.save();
      const size = termRef.current?.size() ?? { cols: 100, rows: 24 };
      await api.post(`/api/projects/${projectId}/terminal`, { file_id: activeFile.id, ...size });
    } catch (e) {
      toast.error(errMsg(e, "Could not run the file."));
    } finally {
      setStarting(false);
    }
  }, [activeFile, canEdit, running, projectId]);

  const stop = useCallback(() => {
    api.post(`/api/projects/${projectId}/terminal/stop`).catch((e) => toast.error(errMsg(e, "Could not stop it.")));
  }, [projectId]);

  const applySuggestion = async (c: Comment) => {
    if (c.suggestion === null) return;
    editorRef.current?.replaceLines(c.line_number, c.line_number, c.suggestion);
    try {
      const r = await api.patch<Comment>(`/api/comments/${c.id}/resolve`, { resolved: true });
      upsertComment(r.data);
      toast.success(`Applied to line ${c.line_number}`);
    } catch (e) { toast.error(errMsg(e, "Applied, but the thread is still open.")); }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && !e.shiftKey && e.key.toLowerCase() === "p") { e.preventDefault(); setShowQuickOpen(true); }
      if (mod && e.shiftKey && e.key.toLowerCase() === "f") { e.preventDefault(); setLeftMode("search"); }
      if (e.key === "Escape" && followingRef.current && !document.querySelector("[role=dialog]")) setFollowing(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const onDragStart = (e: React.MouseEvent) => {
    const startY = e.clientY, startH = terminalHeight;
    const onMove = (ev: MouseEvent) => {
      const max = Math.min(600, window.innerHeight * 0.6);
      setTerminalHeight(Math.max(100, Math.min(max, startH + startY - ev.clientY)));
    };
    const onUp = () => { window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  if (notFound) {
    return (
      <div className="h-screen flex flex-col items-center justify-center gap-2 text-center px-4">
        <span className="inline-flex w-12 h-12 items-center justify-center rounded-2xl border border-editor-border-strong bg-editor-surface mb-3"><FolderX size={22} strokeWidth={1.8} /></span>
        <p className="text-[16px] font-semibold">Project not found</p>
        <p className="text-[13px] text-editor-muted">It does not exist, or you are not a member of it.</p>
        <Link href="/" className="btn-secondary mt-4"><ArrowLeft size={15} /> Back to projects</Link>
      </div>
    );
  }
  if (!user || !project || !role) {
    return <div className="h-screen flex items-center justify-center text-[13px] text-editor-muted"><span className="appear-late inline-flex items-center"><span className="spinner mr-2" />Loading project</span></div>;
  }

  const openComments = comments.filter((c) => !c.parent_id && !c.resolved).length;
  const issues = analysis.length;
  const count = (n: number) => n > 0 && <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-editor-raised text-[10px] font-semibold text-editor-text inline-flex items-center justify-center tabular-nums">{n}</span>;

  return (
    <div className="h-screen flex flex-col bg-editor-bg text-editor-text overflow-hidden max-md:h-auto max-md:min-h-screen max-md:overflow-visible">
      <header className="shrink-0 border-b border-editor-border bg-editor-panel flex items-center h-12 px-3 gap-2.5">
        <Link href="/" className="rounded-lg hover:opacity-85 transition-opacity" aria-label="All projects" title="All projects"><Mark size={26} /></Link>
        <ChevronRight size={14} className="text-editor-faint shrink-0" />
        <span className="text-[14px] font-semibold truncate max-w-[30vw]">{project.name}</span>
        <span className="chip capitalize max-sm:hidden">{role}</span>
        {project.review_summary.length > 0 && (
          <span className="hidden lg:flex items-center gap-1.5 ml-1">
            {project.review_summary.map((s) => (
              <span key={s.reviewer.id} className={`chip ${STATUS[s.status].cls}`} title={`${s.reviewer.username}: ${STATUS[s.status].label}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${STATUS[s.status].dot}`} />{s.reviewer.username}
              </span>
            ))}
          </span>
        )}

        <div className="ml-auto flex items-center gap-1.5">
          {people.length > 0 && (
            <div className="flex items-center -space-x-1.5 mr-2" role="group" aria-label={`${people.length} people in this project`}>
              {people.slice(0, 6).map((p) => {
                const me = p.user_id === user.id;
                const where = files.find((f) => f.id === p.file_id)?.name;
                const here = presence.some((x) => x.user_id === p.user_id);
                const followed = following?.id === p.user_id;
                return (
                  <button key={p.user_id} onClick={() => follow(p)} disabled={me}
                    title={me ? "You" : `${p.username}${where ? ` · ${where}` : ""} — ${followed ? "stop following" : "click to follow"}`}
                    aria-label={me ? "You" : `${followed ? "Stop following" : "Follow"} ${p.username}`} aria-pressed={me ? undefined : followed}
                    className={`relative rounded-full ring-2 transition-transform enabled:hover:-translate-y-0.5 ${followed ? "ring-white z-10" : "ring-editor-panel"} ${here || me ? "" : "opacity-60"}`}>
                    <Avatar user={{ id: p.user_id, username: p.username }} size={24} />
                  </button>
                );
              })}
              {people.length > 6 && <span className="pl-3 text-[11px] text-editor-muted">+{people.length - 6}</span>}
            </div>
          )}
          <button onClick={() => setShowQuickOpen(true)} className="hidden sm:inline-flex items-center gap-2 h-8 pl-2.5 pr-1.5 w-56 rounded-lg border border-editor-border bg-editor-bg text-[13px] text-editor-faint hover:border-editor-border-strong hover:text-editor-muted transition-colors" title="Go to file (Ctrl+P)">
            <Search size={14} /> Go to file… <kbd className="kbd ml-auto">⌘P</kbd>
          </button>
          <ExportMenu projectId={projectId} canPush={canEdit} />
          <button onClick={() => setShowShare(true)} className="btn-secondary"><UserPlus size={15} /><span className="hidden sm:inline">{role === "owner" ? "Share" : "Members"}</span></button>
          <NotificationBell onNavigate={navigate} />
          <Link href="/profile" aria-label="Your profile" className="ml-1 rounded-full hover:opacity-85 transition-opacity"><Avatar user={user} size={28} /></Link>
        </div>
      </header>

      <div className="flex-1 flex min-h-0 max-md:flex-col">
        <aside className="w-64 shrink-0 flex flex-col border-r border-editor-border bg-editor-panel min-h-0 max-md:w-full max-md:h-60 max-md:border-r-0 max-md:border-b">
          <div className="shrink-0 grid grid-cols-2 gap-1 p-2 border-b border-editor-border" role="tablist">
            {(["files", "search"] as const).map((m) => (
              <button key={m} role="tab" aria-selected={leftMode === m} onClick={() => setLeftMode(m)} className="tab tab-pill relative">
                {leftMode === m && <motion.span layoutId="left-pill" transition={layoutSpring} className="pill" />}
                <span className="relative inline-flex items-center gap-1.5">{m === "files" ? <><Files size={14} /> Files</> : <><Search size={14} /> Search</>}</span>
              </button>
            ))}
          </div>
          <div key={leftMode} className="flex-1 min-h-0 fade-swap">
            {leftMode === "files" ? (
              <FileList projectId={projectId} files={files} selectedFileId={activeId} canEdit={canEdit}
                onSelect={openFile} onCreated={onCreated} onDeleted={onDeleted} onRenamed={onRenamed} onZipUploaded={onZipUploaded} />
            ) : (
              <SearchPanel projectId={projectId} onOpen={(fid, line) => openFile(fid, line)} />
            )}
          </div>
        </aside>

        <main className="flex-1 min-w-0 flex flex-col max-md:flex-none max-md:h-[75vh]">
          {tabs.length > 0 && (
            <div className="shrink-0 h-10 flex items-stretch border-b border-editor-border bg-editor-panel">
              <div className="flex-1 min-w-0 flex overflow-x-auto" role="tablist" aria-label="Open files">
                {tabs.map((id) => {
                  const f = files.find((x) => x.id === id);
                  if (!f) return null;
                  const active = id === activeId;
                  return (
                    <div key={id} role="tab" aria-selected={active} tabIndex={0}
                      onClick={() => setActiveId(id)}
                      onKeyDown={(e) => { if (e.key === "Enter") setActiveId(id); }}
                      onAuxClick={(e) => { if (e.button === 1) closeTab(id); }}
                      title={f.name}
                      className={`tab-in group relative shrink-0 flex items-center gap-1.5 pl-3 pr-1.5 border-r border-editor-border cursor-pointer text-[13px] transition-colors ${
                        active ? "bg-editor-bg text-editor-text after:absolute after:inset-x-0 after:top-0 after:h-[2px] after:bg-white" : "text-editor-muted hover:text-editor-text hover:bg-editor-surface/50"}`}>
                      <FileCode2 size={14} className={active ? "text-editor-text" : "text-editor-faint"} />
                      <span>{f.name.split("/").pop()}</span>
                      <button onClick={(e) => { e.stopPropagation(); closeTab(id); }} aria-label={`Close ${f.name}`}
                        className={`icon-btn !w-5 !h-5 ${active ? "" : "[@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-visible:opacity-100"}`}><X size={13} /></button>
                    </div>
                  );
                })}
              </div>
              {activeFile && (
                <div className="shrink-0 flex items-center gap-3 px-3">
                  {canEdit && <span className={`hidden sm:inline-flex items-center gap-1.5 text-[12px] ${SAVE_LABEL[saveStatus][1]}`}>{SAVE_LABEL[saveStatus][0]}</span>}
                  {runLang && canEdit && (term?.running ? (
                    <button onClick={stop} title={`Stop ${term.file_name ?? "the program"}`} className="btn-secondary h-7 px-2.5 text-[12px]">
                      <Square size={11} fill="currentColor" /> Stop
                    </button>
                  ) : (
                    <button onClick={run} disabled={starting || syncStatus !== "synced"} title={`Run the project from ${activeFile.name} (F5)`} className="btn-primary h-7 px-2.5 text-[12px]">
                      {starting ? <><span className="spinner !w-3 !h-3 !border-black/20 !border-t-black" /> Starting</> : <><Play size={13} fill="currentColor" /> Run</>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <AnimatePresence initial={false}>
          {following && (
            <motion.div key="follow" initial={{ height: 0, opacity: 0 }} animate={{ height: 32, opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={smooth}
              className="shrink-0 overflow-hidden h-8 flex items-center gap-2 px-3 border-b border-editor-border bg-editor-surface text-[12px]">
              <Eye size={13} /> Following <span className="font-semibold">{following.username}</span>
              <span className="text-editor-muted">· their file and scroll position</span>
              <button onClick={() => setFollowing(null)} className="btn-ghost h-6 px-2 text-[12px] ml-auto">Stop <kbd className="kbd">Esc</kbd></button>
            </motion.div>
          )}
          </AnimatePresence>
          <div className="flex-1 min-h-0">
            {activeFile ? (
              <CodeEditor ref={editorRef} file={activeFile} openFileIds={tabs} user={user} canEdit={canEdit}
                comments={comments} analysis={analysis} selectedLine={selectedLine}
                onLineClick={(l) => { setSelectedLine(l); setRightTab("comments"); }}
                onRun={run} onSaved={onSaved} onSaveStatus={setSaveStatus} onSyncStatus={setSyncStatus}
                onViewport={(top, cursor) => { if (activeIdRef.current !== null) emitViewport(activeIdRef.current, top, cursor); }} />
            ) : (
              <div className="fade-swap h-full flex flex-col items-center justify-center text-center gap-1.5 text-editor-muted px-6">
                <span className="inline-flex w-14 h-14 items-center justify-center rounded-2xl border border-editor-border-strong bg-editor-panel mb-4 text-editor-text">
                  <FileCode2 size={24} strokeWidth={1.6} />
                </span>
                <p className="text-[15px] font-semibold text-editor-text">{files.length ? "Open a file to start" : "This project has no files yet"}</p>
                <p className="text-[13px]">
                  {files.length ? <>Pick one on the left, or press <kbd className="kbd">⌘P</kbd>. Click a teammate&apos;s avatar above to follow them.</> : canEdit ? "Create a file, upload a .zip or import from GitHub on the left." : "Ask an editor to add some."}
                </p>
              </div>
            )}
          </div>

          <AnimatePresence initial={false}>
          {showTerminal && (
            <motion.div key="terminal" initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }}
              transition={{ duration: 0.28, ease: [0.23, 1, 0.32, 1] }} className="shrink-0 overflow-hidden">
              <div onMouseDown={onDragStart} role="separator" aria-orientation="horizontal" aria-label="Resize terminal panel"
                className="shrink-0 h-1 cursor-row-resize border-t border-editor-border hover:bg-white/20 transition-colors" />
              <div style={{ height: terminalHeight }} className="shrink-0">
                <SharedTerminal ref={termRef} state={term} canType={canEdit} canStop={canEdit}
                  onInput={emitTermInput} onStop={stop} onClose={() => setShowTerminal(false)} />
              </div>
            </motion.div>
          )}
          </AnimatePresence>
        </main>

        <aside className="w-[340px] shrink-0 border-l border-editor-border flex flex-col bg-editor-panel min-h-0 max-md:w-full max-md:h-[75vh] max-md:border-l-0 max-md:border-t">
          <div className="shrink-0 flex gap-1 p-2 border-b border-editor-border" role="tablist" aria-label="Side panel">
            {([
              ["comments", "Notes", MessageSquareText, openComments],
              ["analysis", "Issues", ScanSearch, issues],
              ["chat", "Chat", MessageCircle, chatUnread],
              ["changes", "Changes", GitMerge, 0],
              ["review", "Review", GitPullRequestArrow, 0],
              ["history", "History", History, 0],
              ["activity", "Activity", ActivityIcon, 0],
            ] as [RightTab, string, typeof History, number][]).map(([t, label, Icon, n]) => {
              const active = rightTab === t;
              return (
                <button key={t} role="tab" aria-selected={active} onClick={() => setRightTab(t)} title={label} aria-label={label}
                  className={`tab tab-pill relative basis-9 min-w-9 shrink-0 overflow-hidden ${active ? "grow" : "grow-0 !px-0"}`}>
                  {active && <motion.span layoutId="right-pill" transition={layoutSpring} className="pill" />}
                  <span className="relative inline-flex items-center gap-1.5 min-w-0">
                    <Icon size={14} className="shrink-0" />
                    {active && <span className="truncate fade-swap">{label}</span>}
                    {active && count(n)}
                  </span>
                  {!active && n > 0 && <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-white" aria-hidden />}
                </button>
              );
            })}
          </div>
          <div key={rightTab} className="flex-1 min-h-0 fade-swap">
            {rightTab === "review" ? (
              <ReviewPanel projectId={projectId} role={role} onSubmitted={loadProject} />
            ) : rightTab === "chat" ? (
              <ChatPanel projectId={projectId} me={user} messages={chat} hasMore={chatMore}
                onLoadOlder={() => { if (chat[0]) loadChat(chat[0].id).catch(() => {}); }}
                onSent={(m) => setChat((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]))} />
            ) : rightTab === "changes" ? (
              <ChangesPanel projectId={projectId} role={role} me={user} files={files} version={changesVersion}
                openId={openChange} onOpen={setOpenChange} onMerged={() => { loadFiles().catch(() => {}); }} />
            ) : rightTab === "activity" ? (
              <div className="h-full overflow-y-auto">
                <ActivityPanel items={activity ?? []} loading={activity === null} onOpenFile={(id) => openFile(id)}
                  onOpenChange={(id) => { setRightTab("changes"); setOpenChange(id); }} />
              </div>
            ) : !activeFile ? (
              <p className="py-12 px-6 text-center text-[13px] text-editor-muted">Open a file to see its {rightTab === "analysis" ? "issues" : rightTab === "comments" ? "notes" : rightTab}</p>
            ) : rightTab === "comments" ? (
              <CommentPanel fileId={activeFile.id} comments={comments} selectedLine={selectedLine} role={role} me={user}
                lineText={(l) => editorRef.current?.getValue().split("\n")[l - 1] ?? ""}
                onLineSelect={(l) => { setSelectedLine(l); editorRef.current?.revealLine(l); }}
                onUpsert={upsertComment} onRemove={removeComment} onApplySuggestion={applySuggestion} />
            ) : rightTab === "analysis" ? (
              <AnalysisPanel results={analysis} canRun={canReview} running={analysing} hasRun={analysedOnce}
                onRun={() => runAnalysis()} onLineSelect={(l) => { setSelectedLine(l); editorRef.current?.revealLine(l); }} />
            ) : (
              <SnapshotsPanel fileId={activeFile.id} filename={activeFile.name} language={languageOf(activeFile.name)} canEdit={canEdit}
                getCurrent={() => editorRef.current?.getValue() ?? ""}
                beforeSnapshot={async () => { await editorRef.current?.save(); }}
                onRestore={(content) => { editorRef.current?.replaceAll(content); toast.success("Snapshot restored"); }} />
            )}
          </div>
        </aside>
      </div>

      <footer className="shrink-0 h-7 border-t border-editor-border bg-editor-panel flex items-center gap-4 px-3 text-[12px] text-editor-muted">
        <span className="flex items-center gap-1.5">
          <span className={`w-2 h-2 rounded-full ${!activeFile ? "bg-editor-faint" : syncStatus === "synced" ? "bg-editor-green" : syncStatus === "offline" ? "bg-editor-red" : "bg-editor-yellow animate-pulse-dot"}`} />
          {!activeFile ? "No file open" : syncStatus === "synced" ? (canEdit ? "Live · editing" : "Live · read only") : syncStatus === "offline" ? "Offline" : "Connecting…"}
        </span>
        {activeFile && <span className="capitalize">{languageOf(activeFile.name)}</span>}
        {selectedLine && <span className="tabular-nums">Ln {selectedLine}</span>}
        {activeFile && runLang && <span className="hidden sm:inline">Runs as {runLang}</span>}
        <button onClick={() => setShowTerminal((v) => !v)} className="ml-auto inline-flex items-center gap-1.5 h-5 px-2 -mr-1 rounded-md hover:bg-editor-surface hover:text-editor-text transition-colors">
          {term?.running ? <span className="w-1.5 h-1.5 rounded-full bg-editor-green animate-pulse-dot" /> : <TerminalSquare size={13} />}
          {showTerminal ? "Hide terminal" : term?.running ? `Running ${term.file_name?.split("/").pop()}` : "Terminal"}
        </button>
      </footer>

      <AnimatePresence>
      {showShare && (
        <ShareDialog key="share" projectId={projectId} role={role} me={user} onClose={() => setShowShare(false)}
          onLeft={() => { toast.success("You left the project"); router.replace("/"); }} />
      )}
      </AnimatePresence>
      {showQuickOpen && <QuickOpen files={files} onPick={(f) => openFile(f)} onClose={() => setShowQuickOpen(false)} />}
    </div>
  );
}
