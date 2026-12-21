"use client";

import { AnimatePresence } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { Camera, RotateCcw } from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { defineTheme, THEME } from "@/lib/monacoTheme";
import Modal from "@/components/ui/Modal";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { Avatar } from "@/components/CommentPanel";
import { Snapshot, SnapshotDetail } from "@/types";

const DiffEditor = dynamic(() => import("@/lib/monaco").then((m) => m.DiffEditor), { ssr: false });

interface Props {
  fileId: number;
  filename: string;
  language: string;
  canEdit: boolean;
  getCurrent: () => string;
  beforeSnapshot: () => Promise<void>;
  onRestore: (content: string) => void;
}

export default function SnapshotsPanel({ fileId, filename, language, canEdit, getCurrent, beforeSnapshot, onRestore }: Props) {
  const confirm = useConfirm();
  const [items, setItems] = useState<Snapshot[] | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [diff, setDiff] = useState<{ snap: SnapshotDetail; current: string } | null>(null);

  const load = useCallback(() => {
    api.get<Snapshot[]>(`/api/files/${fileId}/snapshots`).then((r) => setItems(r.data)).catch(() => setItems([]));
  }, [fileId]);
  useEffect(() => { setItems(null); load(); }, [load]);

  const create = async () => {
    setBusy(true);
    try {
      await beforeSnapshot();
      await api.post(`/api/files/${fileId}/snapshots`, { message: message.trim() });
      setMessage("");
      toast.success("Snapshot saved");
      load();
    } catch (e) { toast.error(errMsg(e, "Could not save the snapshot.")); }
    finally { setBusy(false); }
  };

  const open = async (s: Snapshot) => {
    try {
      const r = await api.get<SnapshotDetail>(`/api/snapshots/${s.id}`);
      setDiff({ snap: r.data, current: getCurrent() });
    } catch (e) { toast.error(errMsg(e, "Could not load the snapshot.")); }
  };

  const restore = async () => {
    if (!diff) return;
    const ok = await confirm({
      title: "Restore this snapshot?",
      body: "The file content is replaced for everyone editing it. You can undo with Ctrl+Z.",
      confirmLabel: "Restore",
    });
    if (!ok) return;
    onRestore(diff.snap.content);
    setDiff(null);
  };

  return (
    <div className="flex flex-col h-full">
      {canEdit && (
        <div className="p-4 border-b border-editor-border flex gap-2">
          <input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={500}
            onKeyDown={(e) => { if (e.key === "Enter") create(); }}
            placeholder="Note (optional)" className="field h-8" aria-label="Snapshot note" />
          <button onClick={create} disabled={busy} className="btn-secondary shrink-0"><Camera size={14} /> Save</button>
        </div>
      )}
      <div className="flex-1 overflow-y-auto">
        {items === null ? <p className="appear-late py-12 text-center text-[13px] text-editor-muted"><span className="spinner mr-2" />Loading</p>
          : items.length === 0 ? <p className="fade-swap py-12 text-center text-[13px] text-editor-muted px-6">No snapshots yet.{canEdit ? " Save one to compare versions later." : ""}</p>
          : items.map((s) => (
            <button key={s.id} onClick={() => open(s)}
              className="item-in w-full text-left px-4 py-3 border-b border-editor-border hover:bg-editor-surface transition-colors flex gap-2.5 items-start">
              <Avatar user={s.author} size={22} />
              <span className="min-w-0">
                <span className="block text-[13px] font-medium truncate">{s.message || <span className="text-editor-muted">No note</span>}</span>
                <span className="block text-[11px] text-editor-muted">{s.author.username} · {timeAgo(s.created_at)}</span>
              </span>
            </button>
          ))}
      </div>
      <AnimatePresence>
      {diff && (
        <Modal key="diff" wide title={`${filename} — snapshot vs. current`} onClose={() => setDiff(null)}>
          <div className="flex flex-col h-full gap-3">
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-editor-muted">
              <span className="chip !text-editor-red !border-editor-red/30">Snapshot</span>
              <span>“{diff.snap.message || "No note"}” by {diff.snap.author.username}, {timeAgo(diff.snap.created_at)}</span>
              <span className="chip !text-editor-green !border-editor-green/30 ml-2">Current</span>
              {canEdit && <button onClick={restore} className="btn-primary ml-auto"><RotateCcw size={14} /> Restore snapshot</button>}
            </div>
            <div className="flex-1 min-h-0 overflow-hidden rounded-xl border border-editor-border">
              <DiffEditor original={diff.snap.content} modified={diff.current} language={language} theme={THEME} beforeMount={defineTheme}
                options={{ readOnly: true, renderSideBySide: true, minimap: { enabled: false }, fontSize: 12, scrollBeyondLastLine: false }} />
            </div>
          </div>
        </Modal>
      )}
      </AnimatePresence>
    </div>
  );
}
