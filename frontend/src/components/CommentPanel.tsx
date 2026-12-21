"use client";

import { userAvatarUrl } from "@/lib/avatar";
import { useState } from "react";
import Markdown from "@/components/Markdown";
import { Check, ChevronDown, ChevronRight, CornerDownRight, MessageSquarePlus, Pencil, RotateCcw, Trash2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import api, { errMsg } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { colorFor } from "@/lib/collab";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { atLeast, Comment, Role, UserRef } from "@/types";
import FadeImg from "@/components/ui/FadeImg";

interface Props {
  fileId: number;
  comments: Comment[];
  selectedLine: number | null;
  role: Role;
  me: UserRef;
  lineText: (line: number) => string;
  onLineSelect: (line: number) => void;
  onUpsert: (c: Comment) => void;
  onRemove: (id: number) => void;
  onApplySuggestion: (c: Comment) => void;
}

export function Avatar({ user, size = 20 }: { user: UserRef; size?: number }) {
  const src = userAvatarUrl(user);
  if (src) {
    return <FadeImg src={src} alt="" title={user.username} width={size} height={size} draggable={false}
      className="shrink-0 rounded-full object-cover bg-editor-surface" style={{ width: size, height: size }} />;
  }
  return (
    <span className="shrink-0 rounded-full flex items-center justify-center font-semibold text-[#141414]"
      style={{ width: size, height: size, fontSize: size * 0.45, background: colorFor(user.id) }} title={user.username}>
      {user.username[0]?.toUpperCase()}
    </span>
  );
}

export default function CommentPanel(p: Props) {
  const confirm = useConfirm();
  const canComment = atLeast(p.role, "reviewer");
  const [text, setText] = useState("");
  const [suggest, setSuggest] = useState(false);
  const [suggestion, setSuggestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [showResolved, setShowResolved] = useState(false);

  const roots = p.comments.filter((c) => !c.parent_id)
    .sort((a, b) => a.line_number - b.line_number || a.id - b.id);
  const replies = (id: number) => p.comments.filter((c) => c.parent_id === id).sort((a, b) => a.id - b.id);
  const open = roots.filter((c) => !c.resolved);
  const resolved = roots.filter((c) => c.resolved);

  const post = async () => {
    if (!text.trim() || !p.selectedLine || busy) return;
    setBusy(true);
    try {
      const r = await api.post<Comment>(`/api/comments/${p.fileId}`, {
        line_number: p.selectedLine, text: text.trim(), suggestion: suggest ? suggestion : undefined,
      });
      p.onUpsert(r.data);
      setText(""); setSuggest(false); setSuggestion("");
    } catch (e) {
      toast.error(errMsg(e, "Could not post the comment."));
    } finally {
      setBusy(false);
    }
  };

  const toggleSuggest = () => {
    if (!suggest && p.selectedLine) setSuggestion(p.lineText(p.selectedLine));
    setSuggest(!suggest);
  };

  return (
    <div className="flex flex-col h-full">
      {canComment ? (
        <div className="p-4 border-b border-editor-border">
          <div className={`flex items-center gap-2 text-[12px] mb-2.5 ${p.selectedLine ? "text-editor-text" : "text-editor-muted"}`}>
            <MessageSquarePlus size={14} className="shrink-0" />
            {p.selectedLine ? <>New note on <span className="font-mono text-[11px] font-semibold px-1.5 rounded bg-editor-surface border border-editor-border">L{p.selectedLine}</span></> : "Click a line in the editor to comment on it"}
          </div>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={5000}
            disabled={!p.selectedLine}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) post(); }}
            placeholder={p.selectedLine ? "Write a comment… Markdown and @name work (Ctrl+Enter)" : "Select a line first"}
            className="field resize-none disabled:opacity-40" />
          {suggest && (
            <textarea value={suggestion} onChange={(e) => setSuggestion(e.target.value)} rows={3} spellCheck={false}
              aria-label="Suggested replacement for the line"
              className="field resize-none mt-2 font-mono text-[12px] !border-editor-green/40 !bg-editor-green/[0.06] text-editor-green" />
          )}
          <div className="flex items-center justify-between mt-2">
            <button type="button" onClick={toggleSuggest} disabled={!p.selectedLine}
              className={`btn-ghost h-7 px-2 text-[12px] ${suggest ? "!text-editor-green" : ""}`}>
              <Wand2 size={14} /> {suggest ? "Remove suggestion" : "Suggest change"}
            </button>
            <button onClick={post} disabled={busy || !text.trim() || !p.selectedLine} className="btn-primary h-7 text-[12px]">
              {busy ? "Posting…" : "Comment"}
            </button>
          </div>
        </div>
      ) : (
        <p className="p-4 border-b border-editor-border text-[12px] text-editor-muted">Viewers can read comments but not write them.</p>
      )}

      <div className="flex-1 overflow-y-auto">
        {open.length === 0 && resolved.length === 0 && (
          <div className="fade-swap py-14 px-6 text-center">
            <p className="text-[13px] font-medium">No notes on this file yet</p>
            <p className="mt-1 text-[12px] text-editor-muted">Start a thread from any line of code.</p>
          </div>
        )}
        {open.map((c) => <Thread key={c.id} c={c} replies={replies(c.id)} {...p} confirm={confirm} />)}
        {resolved.length > 0 && (
          <button onClick={() => setShowResolved(!showResolved)}
            className="w-full flex items-center gap-1.5 text-left px-4 py-3 text-[12px] text-editor-muted hover:text-editor-text transition-colors">
            {showResolved ? <ChevronDown size={14} /> : <ChevronRight size={14} />} {resolved.length} resolved thread{resolved.length > 1 ? "s" : ""}
          </button>
        )}
        {showResolved && resolved.map((c) => <Thread key={c.id} c={c} replies={replies(c.id)} {...p} confirm={confirm} />)}
      </div>
    </div>
  );
}

function Thread(props: Props & { c: Comment; replies: Comment[]; confirm: ReturnType<typeof useConfirm> }) {
  const { c, replies, role } = props;
  const [reply, setReply] = useState("");
  const [replying, setReplying] = useState(false);
  const canComment = atLeast(role, "reviewer");

  const resolve = async () => {
    try {
      const r = await api.patch<Comment>(`/api/comments/${c.id}/resolve`, { resolved: !c.resolved });
      props.onUpsert(r.data);
    } catch (e) { toast.error(errMsg(e, "Could not update the thread.")); }
  };

  const sendReply = async () => {
    if (!reply.trim()) return;
    try {
      const r = await api.post<Comment>(`/api/comments/${props.fileId}`, { line_number: c.line_number, text: reply.trim(), parent_id: c.id });
      props.onUpsert(r.data);
      setReply(""); setReplying(false);
    } catch (e) { toast.error(errMsg(e, "Could not post the reply.")); }
  };

  return (
    <div className={`item-in mx-3 my-3 rounded-xl border bg-editor-bg p-3 transition-[border-color,opacity] duration-200 ${props.selectedLine === c.line_number ? "border-editor-border-strong" : "border-editor-border"} ${c.resolved ? "opacity-60" : ""}`}>
      <div className="flex items-center gap-2 mb-2.5">
        <button onClick={() => props.onLineSelect(c.line_number)} title="Go to line"
          className={`font-mono text-[11px] font-semibold h-5 px-1.5 rounded border transition-colors ${
            props.selectedLine === c.line_number ? "bg-white text-[#111] border-white" : "border-editor-border text-editor-muted hover:text-editor-text hover:border-editor-border-strong"}`}>
          L{c.line_number}
        </button>
        {c.resolved && <span className="chip !text-editor-green !border-editor-green/30"><Check size={11} /> Resolved</span>}
        {canComment && (
          <button onClick={resolve} className="btn-ghost ml-auto h-6 px-2 text-[12px]">
            {c.resolved ? <><RotateCcw size={12} /> Reopen</> : <><Check size={13} /> Resolve</>}
          </button>
        )}
      </div>
      <CommentBody {...props} c={c} />
      {replies.map((r) => <div key={r.id} className="item-in ml-2.5 pl-3 mt-3 border-l-2 border-editor-border"><CommentBody {...props} c={r} /></div>)}
      {canComment && (replying ? (
        <div className="mt-3">
          <textarea autoFocus value={reply} onChange={(e) => setReply(e.target.value)} rows={2} maxLength={5000}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) sendReply();
              if (e.key === "Escape") setReplying(false);
            }}
            placeholder="Reply… (Ctrl+Enter)" className="field resize-none" />
          <div className="flex justify-end gap-1.5 mt-2">
            <button onClick={() => setReplying(false)} className="btn-ghost h-7 text-[12px]">Cancel</button>
            <button onClick={sendReply} disabled={!reply.trim()} className="btn-primary h-7 text-[12px]">Reply</button>
          </div>
        </div>
      ) : (
        <button onClick={() => setReplying(true)} className="mt-2.5 inline-flex items-center gap-1.5 text-[12px] text-editor-muted hover:text-editor-text transition-colors min-h-[24px]">
          <CornerDownRight size={13} /> Reply
        </button>
      ))}
    </div>
  );
}

function CommentBody(props: Props & { c: Comment; confirm: ReturnType<typeof useConfirm> }) {
  const { c, me, role } = props;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(c.text);
  const mine = c.author.id === me.id;
  const canDelete = mine || role === "owner";

  const saveEdit = async () => {
    try {
      const r = await api.patch<Comment>(`/api/comments/${c.id}`, { text: draft });
      props.onUpsert(r.data);
      setEditing(false);
    } catch (e) { toast.error(errMsg(e, "Could not edit the comment.")); }
  };

  const remove = async () => {
    const ok = await props.confirm({
      title: "Delete this comment?",
      body: c.parent_id ? "The reply will be removed." : "The whole thread, with its replies, will be removed.",
      confirmLabel: "Delete", danger: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/api/comments/${c.id}`);
      props.onRemove(c.id);
    } catch (e) { toast.error(errMsg(e, "Could not delete the comment.")); }
  };

  return (
    <div className="group">
      <div className="flex items-center gap-1.5">
        <Avatar user={c.author} size={22} />
        <span className="text-[13px] font-semibold">{c.author.username}</span>
        <span className="text-[11px] text-editor-muted" title={new Date(c.created_at + "Z").toLocaleString()}>
          {timeAgo(c.created_at)}{c.updated_at !== c.created_at ? " · edited" : ""}
        </span>
        <span className="ml-auto flex gap-0.5 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
          {mine && !editing && <button onClick={() => { setDraft(c.text); setEditing(true); }} className="icon-btn !w-6 !h-6" aria-label="Edit comment" title="Edit"><Pencil size={13} /></button>}
          {canDelete && <button onClick={remove} className="icon-btn !w-6 !h-6 hover:!text-editor-red" aria-label="Delete comment" title="Delete"><Trash2 size={13} /></button>}
        </span>
      </div>
      {editing ? (
        <div className="mt-2">
          <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} maxLength={5000} autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) saveEdit();
              if (e.key === "Escape") setEditing(false);
            }}
            className="field resize-none" />
          <div className="flex justify-end gap-1.5 mt-2">
            <button onClick={() => setEditing(false)} className="btn-ghost h-7 text-[12px]">Cancel</button>
            <button onClick={saveEdit} disabled={!draft.trim()} className="btn-primary h-7 text-[12px]">Save</button>
          </div>
        </div>
      ) : (
        <div className="mt-1.5 pl-[30px]"><Markdown text={c.text} /></div>
      )}
      {c.suggestion !== null && (
        <div className="mt-2.5 ml-[30px] rounded-lg border border-editor-green/30 overflow-hidden">
          <div className="flex items-center justify-between pl-2.5 pr-1 h-8 bg-editor-green/[0.07] border-b border-editor-green/20">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-editor-green"><Wand2 size={12} /> Suggested change · L{c.line_number}</span>
            {atLeast(role, "editor") && !c.resolved && (
              <button onClick={() => props.onApplySuggestion(c)} className="btn-primary h-6 px-2 text-[11px] rounded-md">
                <Check size={12} /> Apply
              </button>
            )}
          </div>
          <pre className="px-2.5 py-2 font-mono text-[12px] text-editor-green whitespace-pre-wrap break-all bg-editor-green/[0.03]"><span className="select-none opacity-60">+ </span>{c.suggestion || " "}</pre>
        </div>
      )}
    </div>
  );
}
