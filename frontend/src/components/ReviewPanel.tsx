"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import api, { errMsg } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { Avatar } from "@/components/CommentPanel";
import { atLeast, Review, ReviewStatus, Role } from "@/types";

export const STATUS: Record<ReviewStatus, { label: string; cls: string; dot: string }> = {
  approved:          { label: "Approved",          cls: "text-editor-green border-editor-green/30 bg-editor-green/10", dot: "bg-editor-green" },
  changes_requested: { label: "Changes requested", cls: "text-editor-red border-editor-red/30 bg-editor-red/10",       dot: "bg-editor-red" },
  commented:         { label: "Commented",         cls: "text-editor-muted",                                          dot: "bg-editor-muted" },
};

export default function ReviewPanel({ projectId, role, onSubmitted }: { projectId: number; role: Role; onSubmitted: () => void }) {
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [status, setStatus] = useState<ReviewStatus>("approved");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.get<Review[]>(`/api/projects/${projectId}/reviews`).then((r) => setReviews(r.data)).catch(() => setReviews([]));
  }, [projectId]);
  useEffect(load, [load]);

  const submit = async () => {
    setBusy(true);
    try {
      await api.post(`/api/projects/${projectId}/reviews`, { status, body: body.trim() });
      setBody("");
      load();
      onSubmitted();
      toast.success("Review submitted");
    } catch (e) { toast.error(errMsg(e, "Could not submit the review.")); }
    finally { setBusy(false); }
  };

  return (
    <div className="flex flex-col h-full">
      {atLeast(role, "reviewer") && (
        <div className="p-4 border-b border-editor-border">
          <p className="section-label mb-2">Your verdict</p>
          <div role="radiogroup" aria-label="Review verdict" className="grid grid-cols-3 gap-1 p-1 mb-3 rounded-lg bg-editor-bg border border-editor-border">
            {(Object.keys(STATUS) as ReviewStatus[]).map((s) => (
              <button key={s} role="radio" aria-checked={status === s} onClick={() => setStatus(s)}
                className={`h-7 rounded-md text-[12px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${status === s ? "bg-editor-surface text-editor-text shadow-[inset_0_0_0_1px_var(--line-strong)]" : "text-editor-muted hover:text-editor-text"}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${STATUS[s].dot}`} />{s === "changes_requested" ? "Changes" : STATUS[s].label}
              </button>
            ))}
          </div>
          <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} maxLength={10000}
            placeholder="Summary for the team (optional)" className="field resize-none" />
          <button onClick={submit} disabled={busy} className="btn-primary w-full mt-2">{busy ? "Submitting…" : "Submit review"}</button>
        </div>
      )}
      <div className="flex-1 overflow-y-auto">
        {reviews === null ? <p className="appear-late py-12 text-center text-[13px] text-editor-muted"><span className="spinner mr-2" />Loading</p>
          : reviews.length === 0 ? <p className="fade-swap py-12 px-6 text-center text-[13px] text-editor-muted">No reviews on this project yet</p>
          : reviews.map((r) => (
            <div key={r.id} className="item-in px-4 py-3 border-b border-editor-border">
              <div className="flex items-center gap-2">
                <Avatar user={r.author} size={22} />
                <span className="text-[13px] font-medium">{r.author.username}</span>
                <span className={`chip ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span>
                <span className="ml-auto text-[11px] text-editor-muted">{timeAgo(r.created_at)}</span>
              </div>
              {r.body && <p className="mt-2 text-[13px] leading-relaxed whitespace-pre-wrap break-words">{r.body}</p>}
            </div>
          ))}
      </div>
    </div>
  );
}
