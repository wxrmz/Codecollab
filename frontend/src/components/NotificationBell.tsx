"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { popVariants } from "@/lib/motion";
import { AtSign, Bell, CheckCheck, GitMerge, GitPullRequestArrow, GitPullRequestClosed, MessageCircle, Reply, UserPlus } from "lucide-react";
import api from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { NOTIFICATION_EVENT } from "@/hooks/useSocket";
import { AppNotification, NotificationKind, NotificationList } from "@/types";

const KIND: Record<NotificationKind, [typeof Bell, string]> = {
  mention: [AtSign, "mentioned you"],
  chat_mention: [MessageCircle, "mentioned you in chat"],
  org_mention: [MessageCircle, "mentioned you in the org chat"],
  reply: [Reply, "replied"],
  review: [GitPullRequestArrow, ""],
  member_added: [UserPlus, ""],
  change_opened: [GitPullRequestArrow, ""],
  change_merged: [GitMerge, ""],
  change_closed: [GitPullRequestClosed, ""],
};

export function notificationHref(n: AppNotification): string {
  if (n.org_id && !n.project_id) return `/orgs/${n.org_id}?tab=chat`;
  const q = new URLSearchParams();
  if (n.change_id) q.set("change", String(n.change_id));
  else if (n.kind === "chat_mention") q.set("tab", "chat");
  else if (n.file_id) { q.set("file", String(n.file_id)); if (n.line) q.set("line", String(n.line)); }
  const s = q.toString();
  return `/projects/${n.project_id}${s ? "?" + s : ""}`;
}

export default function NotificationBell({ onNavigate }: { onNavigate?: (href: string) => void }) {
  const router = useRouter();
  const [data, setData] = useState<NotificationList>({ items: [], unread: 0 });
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    api.get<NotificationList>("/api/notifications").then((r) => setData(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(() => { if (document.visibilityState === "visible") load(); }, 30_000);
    const onLive = (e: Event) => {
      const n = (e as CustomEvent<AppNotification>).detail;
      setData((d) => d.items.some((x) => x.id === n.id) ? d : { items: [n, ...d.items].slice(0, 50), unread: d.unread + 1 });
    };
    window.addEventListener(NOTIFICATION_EVENT, onLive);
    return () => { clearInterval(t); window.removeEventListener(NOTIFICATION_EVENT, onLive); };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, [open]);

  const markRead = (body: { ids?: number[]; all?: boolean }) =>
    api.post<NotificationList>("/api/notifications/read", body).then((r) => setData(r.data)).catch(() => {});

  const pick = (n: AppNotification) => {
    if (!n.read) markRead({ ids: [n.id] });
    setOpen(false);
    const href = notificationHref(n);
    if (onNavigate) onNavigate(href); else router.push(href);
  };

  return (
    <div className="relative" ref={box}>
      <button onClick={() => setOpen((v) => !v)} className="icon-btn relative" aria-haspopup="dialog" aria-expanded={open}
        aria-label={data.unread ? `Notifications, ${data.unread} unread` : "Notifications"} title="Notifications">
        <Bell size={16} />
        {data.unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-white text-black text-[10px] font-bold inline-flex items-center justify-center tabular-nums ring-2 ring-editor-panel">
            {data.unread > 99 ? "99+" : data.unread}
          </span>
        )}
      </button>
      <AnimatePresence>
      {open && (
        <motion.div key="panel" variants={popVariants} initial="hidden" animate="show" exit="exit" role="dialog" aria-label="Notifications"
          className="absolute right-0 top-10 z-50 w-[360px] max-w-[calc(100vw-24px)] rounded-xl border border-editor-border-strong bg-editor-panel shadow-pop overflow-hidden origin-top-right">
          <div className="flex items-center h-11 pl-4 pr-2 border-b border-editor-border">
            <span className="text-[13px] font-semibold">Notifications</span>
            <button onClick={() => markRead({ all: true })} disabled={!data.unread} className="btn-ghost h-7 px-2 text-[12px] ml-auto">
              <CheckCheck size={14} /> Mark all read
            </button>
          </div>
          <ul className="max-h-[420px] overflow-y-auto">
            {data.items.length === 0 && (
              <li className="fade-swap px-4 py-10 text-center text-[13px] text-editor-muted">You are all caught up.</li>
            )}
            {data.items.map((n) => {
              const [Icon, verb] = KIND[n.kind] ?? [Bell, ""];
              return (
                <li key={n.id} className="item-in">
                  <button onClick={() => pick(n)}
                    className={`w-full text-left flex gap-3 px-4 py-3 border-b border-editor-border/60 hover:bg-editor-surface transition-colors ${n.read ? "opacity-60" : ""}`}>
                    <span className="mt-0.5 w-7 h-7 shrink-0 rounded-full bg-editor-surface border border-editor-border inline-flex items-center justify-center"><Icon size={13} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] leading-snug">
                        <span className="font-semibold">{n.actor.username}</span> {verb || n.text}
                        {n.file_name && <span className="text-editor-muted"> in {n.file_name.split("/").pop()}{n.line ? `:${n.line}` : ""}</span>}
                      </span>
                      {verb && <span className="block mt-0.5 text-[12px] text-editor-muted truncate">{n.text}</span>}
                      <span className="block mt-1 text-[11px] text-editor-faint">{n.project_name ?? n.org_name} · {timeAgo(n.created_at)}</span>
                    </span>
                    {!n.read && <span className="mt-2 w-2 h-2 rounded-full bg-white shrink-0" aria-label="Unread" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
}
