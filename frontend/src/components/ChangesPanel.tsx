"use client";

import { AnimatePresence } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { AlertTriangle, FileMinus2, FilePen, FilePlus2, GitMerge, GitPullRequestArrow, GitPullRequestClosed, Plus, Trash2, Undo2 } from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { defineTheme, THEME } from "@/lib/monacoTheme";
import { languageOf } from "@/components/CodeEditor";
import Markdown from "@/components/Markdown";
import Modal from "@/components/ui/Modal";
import { Avatar } from "@/components/CommentPanel";
import { atLeast, ChangeFile, ChangeSetDetail, ChangeSetSummary, FileItem, Role, UserRef } from "@/types";

const Editor = dynamic(() => import("@/lib/monaco"), { ssr: false });
const DiffEditor = dynamic(() => import("@/lib/monaco").then((m) => m.DiffEditor), { ssr: false });

const STATUS = {
  open: { icon: GitPullRequestArrow, label: "Open", cls: "text-editor-text border-editor-border-strong" },
  merged: { icon: GitMerge, label: "Merged", cls: "text-editor-green border-editor-green/30 bg-editor-green/10" },
  closed: { icon: GitPullRequestClosed, label: "Closed", cls: "text-editor-muted border-editor-border" },
} as const;
const ACTION = { add: [FilePlus2, "text-editor-green"], modify: [FilePen, "text-editor-yellow"], delete: [FileMinus2, "text-editor-red"] } as const;
const EDITOR_OPTS = { fontSize: 12, minimap: { enabled: false }, scrollBeyondLastLine: false, fontFamily: "var(--font-mono), Menlo, monospace" };

interface Props {
  projectId: number;
  role: Role;
  me: UserRef;
  files: FileItem[];
  version: number;
  openId: number | null;
  onOpen: (id: number | null) => void;
  onMerged: () => void;
}

export default function ChangesPanel({ projectId, role, me, files, version, openId, onOpen, onMerged }: Props) {
  const [items, setItems] = useState<ChangeSetSummary[] | null>(null);
  const [proposing, setProposing] = useState(false);

  const load = useCallback(() => {
    api.get<ChangeSetSummary[]>(`/api/projects/${projectId}/changes`).then((r) => setItems(r.data))
      .catch((e) => toast.error(errMsg(e, "Could not load changes.")));
  }, [projectId]);
  useEffect(load, [load, version]);

  const open = items?.filter((c) => c.status === "open") ?? [];
  const done = items?.filter((c) => c.status !== "open") ?? [];

  return (
    <div className="h-full flex flex-col">
      <div className="shrink-0 p-3 border-b border-editor-border">
        {atLeast(role, "reviewer") ? (
          <button onClick={() => setProposing(true)} className="btn-secondary w-full"><Plus size={15} /> Propose a change</button>
        ) : <p className="text-[12px] text-editor-muted">Reviewers and editors propose changes; editors merge them.</p>}
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        {items === null ? <div className="p-4 space-y-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-14" />)}</div>
          : items.length === 0 ? (
            <p className="fade-swap py-12 px-6 text-center text-[13px] text-editor-muted">No proposed changes. Bundle edits to several files, then the team reviews the diff and merges it in one step.</p>
          ) : (
            <>
              {[["Open", open], ["Done", done]].map(([label, list]) => (list as ChangeSetSummary[]).length > 0 && (
                <section key={label as string}>
                  <h3 className="section-label px-4 pt-3 pb-1">{label as string}</h3>
                  {(list as ChangeSetSummary[]).map((c) => {
                    const S = STATUS[c.status];
                    return (
                      <button key={c.id} onClick={() => onOpen(c.id)} className="item-in w-full text-left flex gap-3 px-4 py-2.5 hover:bg-editor-surface transition-colors">
                        <S.icon size={15} className={`mt-0.5 shrink-0 ${c.status === "merged" ? "text-editor-green" : c.status === "closed" ? "text-editor-faint" : ""}`} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-medium truncate">{c.title}</span>
                          <span className="block text-[11px] text-editor-faint mt-0.5">#{c.id} · {c.author.username} · {c.file_count} file{c.file_count === 1 ? "" : "s"} · {timeAgo(c.created_at)}</span>
                        </span>
                      </button>
                    );
                  })}
                </section>
              ))}
            </>
          )}
      </div>
      <AnimatePresence>
      {proposing && (
        <ProposeDialog key="propose" projectId={projectId} files={files} onClose={() => setProposing(false)}
          onCreated={(c) => { setProposing(false); load(); onOpen(c.id); }} />
      )}
      {openId !== null && (
        <ChangeDialog key={`change-${openId}`} projectId={projectId} id={openId} role={role} me={me} version={version}
          onClose={() => onOpen(null)} onDecided={(merged) => { load(); if (merged) onMerged(); }} />
      )}
      </AnimatePresence>
    </div>
  );
}

function ChangeDialog({ projectId, id, role, me, version, onClose, onDecided }: {
  projectId: number; id: number; role: Role; me: UserRef; version: number; onClose: () => void; onDecided: (merged: boolean) => void;
}) {
  const [c, setC] = useState<ChangeSetDetail | null>(null);
  const [sel, setSel] = useState(0);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    api.get<ChangeSetDetail>(`/api/projects/${projectId}/changes/${id}`).then((r) => setC(r.data))
      .catch((e) => { toast.error(errMsg(e, "Could not load the change.")); closeRef.current(); });
  }, [projectId, id, version]);

  const decide = async (what: "merge" | "close") => {
    setBusy(true);
    try {
      const r = await api.post<ChangeSetDetail>(`/api/projects/${projectId}/changes/${id}/${what}`, { note });
      setC(r.data);
      toast.success(what === "merge" ? "Merged into the project" : "Change closed");
      onDecided(what === "merge");
    } catch (e) {
      toast.error(errMsg(e, what === "merge" ? "Could not merge." : "Could not close."));
    } finally {
      setBusy(false);
    }
  };

  const f: ChangeFile | undefined = c?.files[sel];
  const conflicts = c?.files.filter((x) => x.conflict).length ?? 0;
  const S = c ? STATUS[c.status] : null;
  const canMerge = atLeast(role, "editor");
  const canClose = c && (c.author.id === me.id || canMerge);

  return (
    <Modal title={c ? `#${c.id} ${c.title}` : "Change"} onClose={onClose} wide>
      {!c || !S ? <div className="h-full flex items-center justify-center appear-late"><span className="spinner" /></div> : (
        <div className="fade-swap h-full flex flex-col gap-3 -mx-1">
          <div className="shrink-0 flex flex-wrap items-center gap-2 text-[12px] text-editor-muted">
            <span className={`chip ${S.cls}`}><S.icon size={12} /> {S.label}</span>
            <Avatar user={c.author} size={18} /><span><span className="text-editor-text font-medium">{c.author.username}</span> proposed {timeAgo(c.created_at)}</span>
            {c.decided_by && <span>· {c.status} by {c.decided_by.username} {c.decided_at && timeAgo(c.decided_at)}</span>}
          </div>
          {c.description && <div className="shrink-0 max-h-28 overflow-y-auto text-[13px] rounded-lg border border-editor-border bg-editor-bg px-3 py-2"><Markdown text={c.description} /></div>}
          {conflicts > 0 && (
            <p className="shrink-0 flex items-start gap-2 text-[12px] text-editor-yellow rounded-lg border border-editor-yellow/30 bg-editor-yellow/10 px-3 py-2">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              {conflicts} file{conflicts === 1 ? "" : "s"} changed in the project after this was proposed. Merging would overwrite that work, so it is blocked; close this and propose again from the current code.
            </p>
          )}
          <div className="flex-1 min-h-0 flex rounded-lg border border-editor-border overflow-hidden">
            <ul className="w-56 shrink-0 border-r border-editor-border overflow-y-auto bg-editor-bg" aria-label="Files in this change">
              {c.files.map((x, i) => {
                const [Icon, cls] = ACTION[x.action];
                return (
                  <li key={x.path}>
                    <button onClick={() => setSel(i)} aria-current={i === sel}
                      className={`w-full flex items-center gap-2 px-3 h-8 text-left text-[12px] ${i === sel ? "bg-editor-surface text-editor-text" : "text-editor-muted hover:text-editor-text"}`}>
                      <Icon size={13} className={`shrink-0 ${cls}`} /><span className="truncate flex-1" title={x.path}>{x.path}</span>
                      {x.conflict && <AlertTriangle size={12} className="text-editor-yellow shrink-0" aria-label="Conflict" />}
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="flex-1 min-w-0">
              {f && (
                <DiffEditor key={`${c.id}-${sel}`} original={f.base_content} modified={f.new_content} language={languageOf(f.path)}
                  theme={THEME} beforeMount={defineTheme} options={{ ...EDITOR_OPTS, readOnly: true, renderSideBySide: true }} />
              )}
            </div>
          </div>
          {c.status === "open" && (canMerge || canClose) && (
            <div className="shrink-0 flex items-center gap-2">
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder="Note for the author (optional)" className="field h-9 flex-1" aria-label="Note" />
              {canClose && <button onClick={() => decide("close")} disabled={busy} className="btn-ghost"><GitPullRequestClosed size={15} /> Close</button>}
              {canMerge && <button onClick={() => decide("merge")} disabled={busy || conflicts > 0} className="btn-primary"><GitMerge size={15} /> Merge {c.files.length} file{c.files.length === 1 ? "" : "s"}</button>}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

interface Draft { path: string; base: string | null; content: string; deleted: boolean }

function ProposeDialog({ projectId, files, onClose, onCreated }: {
  projectId: number; files: FileItem[]; onClose: () => void; onCreated: (c: ChangeSetDetail) => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [newPath, setNewPath] = useState("");
  const [busy, setBusy] = useState(false);

  const inDraft = useMemo(() => new Set(drafts.map((d) => d.path)), [drafts]);
  const current = drafts.find((d) => d.path === sel) ?? null;
  const update = (path: string, fn: (d: Draft) => Draft) => setDrafts((ds) => ds.map((d) => (d.path === path ? fn(d) : d)));

  const addExisting = async (id: number) => {
    const f = files.find((x) => x.id === id);
    if (!f || inDraft.has(f.name)) return;
    try {
      const r = await api.get<{ content: string }>(`/api/files/${id}`);
      setDrafts((ds) => [...ds, { path: f.name, base: r.data.content, content: r.data.content, deleted: false }]);
      setSel(f.name);
    } catch (e) { toast.error(errMsg(e, "Could not load the file.")); }
  };
  const addNew = (e: React.FormEvent) => {
    e.preventDefault();
    const path = newPath.trim().replace(/^\/+/, "");
    if (!path) return;
    if (inDraft.has(path) || files.some((f) => f.name === path)) { toast.error("That file already exists — pick it from the list instead."); return; }
    setDrafts((ds) => [...ds, { path, base: null, content: "", deleted: false }]);
    setSel(path);
    setNewPath("");
  };

  const changed = drafts.filter((d) => d.deleted || d.base === null || d.content !== d.base);
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api.post<ChangeSetDetail>(`/api/projects/${projectId}/changes`, {
        title: title.trim(), description,
        files: changed.map((d) => (d.deleted ? { path: d.path, delete: true } : { path: d.path, content: d.content })),
      });
      toast.success("Change proposed — the team was notified");
      onCreated(r.data);
    } catch (e) {
      toast.error(errMsg(e, "Could not propose the change."));
    } finally {
      setBusy(false);
    }
  };

  const available = files.filter((f) => !inDraft.has(f.name));

  return (
    <Modal title="Propose a change" onClose={onClose} wide>
      <div className="h-full flex flex-col gap-3 -mx-1">
        <div className="shrink-0 grid gap-2 sm:grid-cols-[1fr_1.4fr]">
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Title, e.g. Extract input parsing" className="field h-9" aria-label="Title" autoFocus />
          <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={20000} placeholder="Why — optional, Markdown" className="field h-9" aria-label="Description" />
        </div>
        <div className="flex-1 min-h-0 flex rounded-lg border border-editor-border overflow-hidden">
          <div className="w-60 shrink-0 border-r border-editor-border flex flex-col bg-editor-bg">
            <div className="p-2 space-y-1.5 border-b border-editor-border">
              <select value="" onChange={(e) => addExisting(Number(e.target.value))} className="field h-8 w-full text-[12px]" aria-label="Add a file from the project" disabled={!available.length}>
                <option value="">{available.length ? "Edit a project file…" : "All files added"}</option>
                {available.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
              <form onSubmit={addNew} className="flex gap-1">
                <input value={newPath} onChange={(e) => setNewPath(e.target.value)} maxLength={500} placeholder="new/file.py" className="field h-8 flex-1 min-w-0 text-[12px]" aria-label="New file path" />
                <button type="submit" disabled={!newPath.trim()} className="icon-btn !w-8 !h-8 border border-editor-border" aria-label="Add new file"><Plus size={14} /></button>
              </form>
            </div>
            <ul className="flex-1 min-h-0 overflow-y-auto" aria-label="Files in this change">
              {drafts.length === 0 && <li className="px-3 py-6 text-center text-[12px] text-editor-faint">Add the files you want to change.</li>}
              {drafts.map((d) => {
                const kind = d.deleted ? "delete" : d.base === null ? "add" : "modify";
                const [Icon, cls] = ACTION[kind];
                const touched = d.deleted || d.base === null || d.content !== d.base;
                return (
                  <li key={d.path} className={`group flex items-center ${d.path === sel ? "bg-editor-surface" : ""}`}>
                    <button onClick={() => setSel(d.path)} className="flex-1 min-w-0 flex items-center gap-2 pl-3 h-8 text-left text-[12px]">
                      <Icon size={13} className={`shrink-0 ${touched ? cls : "text-editor-faint"}`} />
                      <span className={`truncate ${d.deleted ? "line-through text-editor-muted" : ""}`} title={d.path}>{d.path}</span>
                    </button>
                    <button onClick={() => { setDrafts((ds) => ds.filter((x) => x.path !== d.path)); if (sel === d.path) setSel(null); }}
                      className="icon-btn !w-7 !h-7 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-visible:opacity-100" aria-label={`Remove ${d.path} from the change`}><Undo2 size={12} /></button>
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="flex-1 min-w-0 flex flex-col">
            {current ? (
              <>
                <div className="shrink-0 h-9 flex items-center gap-2 px-3 border-b border-editor-border text-[12px]">
                  <span className="font-medium truncate">{current.path}</span>
                  {current.base !== null && (
                    <button onClick={() => update(current.path, (d) => ({ ...d, deleted: !d.deleted }))} className={`btn-ghost h-6 px-2 text-[12px] ml-auto ${current.deleted ? "!text-editor-red" : ""}`}>
                      <Trash2 size={12} /> {current.deleted ? "Will be deleted — undo" : "Delete file"}
                    </button>
                  )}
                </div>
                <div className="flex-1 min-h-0">
                  {current.deleted ? <p className="p-6 text-[13px] text-editor-muted">This file will be deleted when the change is merged.</p> : (
                    <Editor key={current.path} defaultValue={current.content} language={languageOf(current.path)} theme={THEME} beforeMount={defineTheme}
                      onChange={(v) => update(current.path, (d) => ({ ...d, content: v ?? "" }))} options={EDITOR_OPTS} />
                  )}
                </div>
              </>
            ) : <p className="m-auto text-[13px] text-editor-muted px-6 text-center">Pick a file on the left to edit your version of it.</p>}
          </div>
        </div>
        <div className="shrink-0 flex items-center gap-2">
          <span className="text-[12px] text-editor-muted">{changed.length} changed file{changed.length === 1 ? "" : "s"}</span>
          <button onClick={onClose} className="btn-ghost ml-auto">Cancel</button>
          <button onClick={submit} disabled={busy || !title.trim() || !changed.length} className="btn-primary"><GitPullRequestArrow size={15} /> Propose change</button>
        </div>
      </div>
    </Modal>
  );
}
