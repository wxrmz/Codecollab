"use client";

import { AnimatePresence, motion } from "motion/react";
import { popVariants } from "@/lib/motion";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Download, ExternalLink, GitBranch, Share } from "lucide-react";
import api, { API_URL, errMsg } from "@/lib/api";
import Modal from "@/components/ui/Modal";

export default function ExportMenu({ projectId, canPush }: { projectId: number; canPush: boolean }) {
  const [open, setOpen] = useState(false);
  const [pushing, setPushing] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, [open]);

  return (
    <div className="relative" ref={box}>
      <button onClick={() => setOpen((v) => !v)} className="btn-ghost" aria-haspopup="menu" aria-expanded={open} title="Export">
        <Share size={15} /><span className="hidden lg:inline">Export</span>
      </button>
      <AnimatePresence>
      {open && (
        <motion.div key="menu" variants={popVariants} initial="hidden" animate="show" exit="exit" role="menu" className="absolute right-0 top-10 z-50 w-56 p-1 rounded-xl border border-editor-border-strong bg-editor-panel shadow-pop origin-top-right">
          <a role="menuitem" href={`${API_URL}/api/projects/${projectId}/export`} onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 h-9 px-2.5 rounded-lg text-[13px] hover:bg-editor-surface"><Download size={15} /> Download .zip</a>
          {canPush && (
            <button role="menuitem" onClick={() => { setOpen(false); setPushing(true); }}
              className="w-full flex items-center gap-2.5 h-9 px-2.5 rounded-lg text-[13px] hover:bg-editor-surface"><GitBranch size={15} /> Push to GitHub…</button>
          )}
        </motion.div>
      )}
      {pushing && <GithubPushDialog key="push" projectId={projectId} onClose={() => setPushing(false)} />}
      </AnimatePresence>
    </div>
  );
}

function GithubPushDialog({ projectId, onClose }: { projectId: number; onClose: () => void }) {
  const [repo, setRepo] = useState("");
  const [branch, setBranch] = useState("main");
  const [message, setMessage] = useState("Update from CodeCollab");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ commit_url: string; files: number } | null>(null);
  const [owner, name] = repo.replace(/^https?:\/\/github\.com\//, "").replace(/\.git$/, "").split("/");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api.post<{ commit_url: string; files: number }>(`/api/projects/${projectId}/github-push`,
        { owner, repo: name, branch: branch.trim(), message: message.trim(), token: token.trim() });
      setDone(r.data);
      setToken("");
    } catch (err) {
      toast.error(errMsg(err, "Push failed."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Push to GitHub" onClose={onClose}>
      {done ? (
        <div className="text-center py-4">
          <p className="text-[14px] font-semibold">Pushed {done.files} file{done.files === 1 ? "" : "s"}</p>
          <a href={done.commit_url} target="_blank" rel="noopener noreferrer" className="btn-secondary mt-4 inline-flex"><ExternalLink size={14} /> Open the commit</a>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-3">
          <label className="text-[13px] font-medium">Repository
            <input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/repo" required className="field h-9 mt-1.5 font-mono !text-[12px]" autoFocus />
          </label>
          <div className="grid grid-cols-[1fr_1.6fr] gap-2">
            <label className="text-[13px] font-medium">Branch
              <input value={branch} onChange={(e) => setBranch(e.target.value)} required maxLength={200} className="field h-9 mt-1.5 font-mono !text-[12px]" />
            </label>
            <label className="text-[13px] font-medium">Commit message
              <input value={message} onChange={(e) => setMessage(e.target.value)} required maxLength={500} className="field h-9 mt-1.5" />
            </label>
          </div>
          <label className="text-[13px] font-medium">Access token
            <input type="password" value={token} onChange={(e) => setToken(e.target.value)} required autoComplete="off" spellCheck={false}
              placeholder="github_pat_…" className="field h-9 mt-1.5 font-mono !text-[12px]" />
          </label>
          <p className="text-[12px] text-editor-muted leading-relaxed">
            A fine-grained token with <span className="text-editor-text">Contents: read and write</span> on this repository. It is used for this push only and is never stored.
            One commit goes on top of the branch: files are added or updated; files that exist only on GitHub stay.
          </p>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className="btn-ghost">Cancel</button>
            <button type="submit" disabled={busy || !owner || !name || !token.trim()} className="btn-primary"><GitBranch size={15} /> {busy ? "Pushing…" : "Push"}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
