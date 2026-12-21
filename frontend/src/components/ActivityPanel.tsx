"use client";

import { FileCode2, GitMerge, GitPullRequestArrow, GitBranch, Link2, Camera, MessageSquareText, UserPlus, Activity as ActivityIcon } from "lucide-react";
import { timeAgo } from "@/lib/format";
import { Activity } from "@/types";

const ICON: Record<string, typeof FileCode2> = {
  file: FileCode2, comment: MessageSquareText, review: GitPullRequestArrow, change: GitMerge, member: UserPlus,
  snapshot: Camera, share: Link2, github: GitBranch,
};

interface Props { items: Activity[]; loading: boolean; onOpenFile: (id: number) => void; onOpenChange: (id: number) => void }

export default function ActivityPanel({ items, loading, onOpenFile, onOpenChange }: Props) {
  if (loading) return <div className="p-4 space-y-3">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-9" />)}</div>;
  if (!items.length) return <p className="fade-swap py-12 px-6 text-center text-[13px] text-editor-muted">Nothing has happened here yet.</p>;
  return (
    <ol className="relative px-4 py-3">
      <span aria-hidden className="absolute left-[27px] top-5 bottom-5 w-px bg-editor-border" />
      {items.map((a) => {
        const Icon = ICON[a.kind] ?? ActivityIcon;
        const target = a.change_id ? () => onOpenChange(a.change_id!) : a.file_id ? () => onOpenFile(a.file_id!) : null;
        return (
          <li key={a.id} className="item-in relative flex gap-3 py-2">
            <span className="relative z-10 w-6 h-6 shrink-0 rounded-full bg-editor-panel border border-editor-border-strong inline-flex items-center justify-center"><Icon size={12} /></span>
            <div className="min-w-0 flex-1 pt-0.5">
              <p className="text-[13px] leading-snug break-words">
                <span className="font-semibold">{a.actor.username}</span>{" "}
                {target ? <button onClick={target} className="text-left hover:underline underline-offset-2">{a.summary}</button> : a.summary}
              </p>
              <p className="text-[11px] text-editor-faint mt-0.5">{timeAgo(a.created_at)}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
