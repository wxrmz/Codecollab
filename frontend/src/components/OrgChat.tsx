"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { io, Socket } from "socket.io-client";
import { ArrowDown, CornerUpLeft, MessageSquare, Pencil, SendHorizontal, SmilePlus, Trash2, VolumeX, X } from "lucide-react";
import { toast } from "sonner";
import api, { API_URL, errMsg } from "@/lib/api";
import { popVariants, smooth } from "@/lib/motion";
import { NOTIFICATION_EVENT } from "@/hooks/useSocket";
import Markdown from "@/components/Markdown";
import { Avatar } from "@/components/ui/Chrome";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { AppNotification, OrgDetail, OrgMessage, OrgRole, User } from "@/types";

const REACTIONS = ["👍", "❤️", "😂", "🎉", "👀", "🚀"];
const RANK: Record<OrgRole, number> = { member: 0, moderator: 1, admin: 2, owner: 3 };
const PAGE = 50;

export const utc = (iso: string) => new Date(/[zZ]|[+-]\d\d:\d\d$/.test(iso) ? iso : iso + "Z");
const time = (iso: string) => utc(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
function dayLabel(d: Date) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const that = new Date(d); that.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - that.getTime()) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return d.toLocaleDateString("en-GB", { weekday: diff < 7 ? "long" : undefined, day: "numeric", month: "long", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
}

export default function OrgChat({ org, me }: { org: OrgDetail; me: User }) {
  const router = useRouter();
  const confirm = useConfirm();
  const [messages, setMessages] = useState<OrgMessage[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [typing, setTyping] = useState<Record<number, string>>({});
  const [replyTo, setReplyTo] = useState<OrgMessage | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [unseen, setUnseen] = useState(0);
  const [flash, setFlash] = useState<number | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const restore = useRef<number | null>(null);
  const socket = useRef<Socket | null>(null);
  const typingTimers = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
  const myRank = RANK[org.role];
  const roleOf = useMemo(() => new Map(org.members.map((x) => [x.user.id, x.role])), [org.members]);
  const mine = org.members.find((m) => m.user.id === me.id);
  const mutedUntil = mine?.muted_until && utc(mine.muted_until) > new Date() ? utc(mine.muted_until) : null;

  const upsert = useCallback((m: OrgMessage) => {
    setMessages((prev) => {
      if (!prev) return prev;
      const i = prev.findIndex((x) => x.id === m.id);
      if (i >= 0) { const next = prev.slice(); next[i] = m; return next; }
      return [...prev, m];
    });
    setMessages((prev) => prev && prev.map((x) => x.reply_to?.id === m.id
      ? { ...x, reply_to: { ...x.reply_to, text: m.deleted ? "" : m.text.slice(0, 140), deleted: m.deleted } } : x));
  }, []);

  useEffect(() => {
    let alive = true;
    api.get<OrgMessage[]>(`/api/orgs/${org.id}/messages`, { params: { limit: PAGE } })
      .then((r) => { if (alive) { setMessages(r.data); setHasMore(r.data.length === PAGE); } })
      .catch((err) => toast.error(errMsg(err, "Could not load the chat.")));
    return () => { alive = false; };
  }, [org.id]);

  useEffect(() => {
    const s = io(API_URL, { withCredentials: true, transports: ["websocket"] });
    socket.current = s;
    s.on("connect", () => s.emit("join_org", { org_id: org.id }));
    s.on("org_message", (m: OrgMessage) => {
      if (m.org_id !== org.id) return;
      setTyping((t) => { if (!(m.author.id in t)) return t; const n = { ...t }; delete n[m.author.id]; return n; });
      if (!stick.current && m.author.id !== me.id) setUnseen((n) => n + 1);
      upsert(m);
    });
    s.on("org_typing", (d: { org_id: number; user_id: number; username: string }) => {
      if (d.org_id !== org.id) return;
      setTyping((t) => ({ ...t, [d.user_id]: d.username }));
      clearTimeout(typingTimers.current[d.user_id]);
      typingTimers.current[d.user_id] = setTimeout(() => setTyping((t) => { const n = { ...t }; delete n[d.user_id]; return n; }), 3500);
    });
    s.on("org_removed", (d: { org_id: number }) => {
      if (d.org_id !== org.id) return;
      toast.error(`You are no longer a member of ${org.name}`);
      router.replace("/");
    });
    s.on("notification", (n: AppNotification) => window.dispatchEvent(new CustomEvent(NOTIFICATION_EVENT, { detail: n })));
    const timers = typingTimers.current;
    return () => { s.disconnect(); socket.current = null; Object.values(timers).forEach(clearTimeout); };
  }, [org.id, org.name, me.id, router, upsert]);

  useLayoutEffect(() => {
    const el = list.current;
    if (!el || !messages) return;
    if (restore.current !== null) { el.scrollTop = el.scrollHeight - restore.current; restore.current = null; }
    else if (stick.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const loadOlder = useCallback(async () => {
    if (!messages?.length || loadingOlder || !hasMore) return;
    setLoadingOlder(true);
    try {
      const r = await api.get<OrgMessage[]>(`/api/orgs/${org.id}/messages`, { params: { limit: PAGE, before_id: messages[0].id } });
      restore.current = (list.current?.scrollHeight ?? 0) - (list.current?.scrollTop ?? 0);
      setMessages((prev) => [...r.data, ...(prev ?? [])]);
      setHasMore(r.data.length === PAGE);
    } catch (err) { toast.error(errMsg(err, "Could not load earlier messages.")); } finally { setLoadingOlder(false); }
  }, [messages, loadingOlder, hasMore, org.id]);

  const onScroll = () => {
    const el = list.current;
    if (!el) return;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
    if (stick.current) setUnseen(0);
    if (el.scrollTop < 80) loadOlder();
  };
  const toBottom = () => {
    const el = list.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    stick.current = true;
    setUnseen(0);
  };

  const jumpTo = (id: number) => {
    const el = document.getElementById(`msg-${id}`);
    if (!el) { toast("That message is further back. Scroll up to load it."); return; }
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setFlash(id);
    setTimeout(() => setFlash((f) => (f === id ? null : f)), 1400);
  };

  const act = async (fn: () => Promise<{ data: OrgMessage }>, fail: string) => {
    try { upsert((await fn()).data); } catch (err) { toast.error(errMsg(err, fail)); }
  };
  const react = (m: OrgMessage, emoji: string) =>
    act(() => api.post(`/api/orgs/${org.id}/messages/${m.id}/reactions`, { emoji }), "Could not react.");
  const remove = async (m: OrgMessage) => {
    if (!(await confirm({ title: "Delete this message?", body: "It is replaced with “Message deleted” for everyone.", confirmLabel: "Delete", danger: true }))) return;
    act(() => api.delete(`/api/orgs/${org.id}/messages/${m.id}`), "Could not delete.");
  };
  const saveEdit = async (m: OrgMessage, text: string) => {
    const body = text.trim();
    if (!body || body === m.text) { setEditing(null); return; }
    await act(() => api.patch(`/api/orgs/${org.id}/messages/${m.id}`, { text: body }), "Could not save the edit.");
    setEditing(null);
  };

  const typers = Object.values(typing);

  return (
    <div className="card relative flex flex-col h-[min(72vh,760px)] min-h-[440px] overflow-hidden">
      <div ref={list} onScroll={onScroll} className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-5 py-4">
        {messages === null ? (
          <div className="space-y-4 p-2">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-12" style={{ width: `${70 - i * 12}%` }} />)}</div>
        ) : messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center gap-3 fade-swap">
            <MessageSquare size={34} className="text-editor-faint" />
            <p className="text-[19px] font-semibold">Start the conversation</p>
            <p className="text-[15px] text-editor-muted max-w-sm">Everyone in {org.name} sees this chat. Mention someone with @ to ping them.</p>
          </div>
        ) : (
          <div className="fade-swap">
            {hasMore && <p className="text-center text-[13px] text-editor-faint py-2">{loadingOlder ? <span className="appear-late inline-block">Loading…</span> : "Scroll up for earlier messages"}</p>}
            {messages.map((m, i) => {
              const prev = messages[i - 1];
              const d = utc(m.created_at);
              const newDay = !prev || utc(prev.created_at).toDateString() !== d.toDateString();
              const grouped = !newDay && prev && !m.reply_to && prev.author.id === m.author.id && !prev.deleted
                && d.getTime() - utc(prev.created_at).getTime() < 5 * 60_000;
              return (
                <Fragment key={m.id}>
                  {newDay && (
                    <div className="flex items-center gap-3 my-4 text-[12.5px] font-medium text-editor-faint">
                      <span className="flex-1 h-px bg-editor-border" />{dayLabel(d)}<span className="flex-1 h-px bg-editor-border" />
                    </div>
                  )}
                  <Message m={m} me={me} grouped={!!grouped} flash={flash === m.id} editing={editing === m.id}
                    canDelete={m.author.id === me.id || (myRank >= RANK.moderator && (roleOf.get(m.author.id) === undefined || RANK[roleOf.get(m.author.id)!] < myRank))}
                    onReply={() => setReplyTo(m)} onEdit={() => setEditing(m.id)} onCancelEdit={() => setEditing(null)}
                    onSaveEdit={(t) => saveEdit(m, t)} onDelete={() => remove(m)} onReact={(e) => react(m, e)} onJump={jumpTo} />
                </Fragment>
              );
            })}
          </div>
        )}
      </div>

      <AnimatePresence>
        {unseen > 0 && (
          <motion.button key="unseen" onClick={toBottom} initial={{ opacity: 0, y: 8, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }} transition={smooth}
            className="absolute left-1/2 -translate-x-1/2 bottom-[92px] btn-secondary h-9 px-4 text-[14px] shadow-pop">
            <ArrowDown size={15} /> {unseen} new message{unseen === 1 ? "" : "s"}
          </motion.button>
        )}
      </AnimatePresence>

      <div className="h-6 px-5 text-[13px] text-editor-muted" aria-live="polite">
        <AnimatePresence>
          {typers.length > 0 && (
            <motion.p key="typing" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={smooth}
              className="flex items-center gap-2">
              <span className="typing-dots" aria-hidden><i /><i /><i /></span>
              {typers.length === 1 ? `${typers[0]} is typing…` : typers.length === 2 ? `${typers[0]} and ${typers[1]} are typing…` : "Several people are typing…"}
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      {mutedUntil ? (
        <div className="border-t border-editor-border px-5 py-4 flex items-center gap-3 text-[15px] text-editor-muted">
          <VolumeX size={18} /> You are muted until {mutedUntil.toLocaleString("en-GB", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" })}.
        </div>
      ) : (
        <Composer org={org} me={me} replyTo={replyTo} onCancelReply={() => setReplyTo(null)}
          onTyping={() => socket.current?.emit("org_typing", { org_id: org.id })}
          onSent={(m) => { stick.current = true; setReplyTo(null); upsert(m); }} />
      )}
    </div>
  );
}

function Message({ m, me, grouped, flash, editing, canDelete, onReply, onEdit, onCancelEdit, onSaveEdit, onDelete, onReact, onJump }: {
  m: OrgMessage; me: User; grouped: boolean; flash: boolean; editing: boolean; canDelete: boolean;
  onReply: () => void; onEdit: () => void; onCancelEdit: () => void; onSaveEdit: (t: string) => void; onDelete: () => void;
  onReact: (emoji: string) => void; onJump: (id: number) => void;
}) {
  const [picker, setPicker] = useState(false);
  const mineMsg = m.author.id === me.id;
  return (
    <div id={`msg-${m.id}`}
      className={`item-in group relative flex gap-3 rounded-xl px-2 -mx-2 transition-colors duration-500 ${grouped ? "pt-0.5" : "pt-3"} pb-0.5 ${flash ? "bg-white/[0.07]" : "hover:bg-white/[0.025]"}`}>
      <span className="w-9 shrink-0">{!grouped && <Avatar user={m.author} size={36} />}</span>
      <div className="min-w-0 flex-1">
        {!grouped && (
          <p className="flex items-baseline gap-2 leading-tight">
            <span className="text-[15px] font-semibold">{mineMsg ? "You" : m.author.username}</span>
            <span className="text-[12.5px] text-editor-faint">{time(m.created_at)}{m.edited && !m.deleted && " · edited"}</span>
          </p>
        )}
        {m.reply_to && (
          <button onClick={() => onJump(m.reply_to!.id)}
            className="mt-1 mb-1 max-w-full flex items-center gap-2 text-left text-[13px] text-editor-muted border-l-2 border-editor-border-strong pl-2.5 hover:text-editor-text hover:border-white/60 transition-colors">
            <CornerUpLeft size={13} className="shrink-0" />
            <span className="font-semibold shrink-0">{m.reply_to.author.username}</span>
            <span className="truncate">{m.reply_to.deleted ? <em>Message deleted</em> : m.reply_to.text}</span>
          </button>
        )}
        {m.deleted ? (
          <p className="text-[14.5px] italic text-editor-faint py-0.5">Message deleted</p>
        ) : editing ? (
          <EditBox initial={m.text} onSave={onSaveEdit} onCancel={onCancelEdit} />
        ) : (
          <div className="text-[15px] leading-relaxed break-words [&_.md]:text-[15px]">
            <Markdown text={m.text} />
            {m.edited && grouped && <span className="block text-[12px] text-editor-faint -mt-0.5">edited</span>}
          </div>
        )}
        {m.reactions.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <AnimatePresence initial={false}>
              {m.reactions.map((r) => {
                const on = r.user_ids.includes(me.id);
                return (
                  <motion.button key={r.emoji} layout initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.85 }}
                    transition={smooth} onClick={() => onReact(r.emoji)} aria-pressed={on}
                    className={`h-7 px-2 rounded-full border text-[13px] inline-flex items-center gap-1.5 active:scale-95 transition-[background-color,border-color,transform] duration-150 ${on ? "bg-white/[0.12] border-white/40" : "bg-editor-surface border-editor-border hover:border-editor-border-strong"}`}>
                    <span>{r.emoji}</span><span className="tabular-nums text-editor-muted">{r.user_ids.length}</span>
                  </motion.button>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </div>

      {!m.deleted && !editing && (
        <div className={`absolute right-2 -top-3 flex items-center gap-0.5 rounded-lg border border-editor-border-strong bg-editor-panel shadow-pop p-0.5 transition-opacity duration-150 ${picker ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"}`}>
          <div className="relative">
            <button onClick={() => setPicker((v) => !v)} className="icon-btn" aria-label="Add reaction" aria-expanded={picker}><SmilePlus size={16} /></button>
            <AnimatePresence>
              {picker && (
                <motion.div key="pick" variants={popVariants} initial="hidden" animate="show" exit="exit"
                  onMouseLeave={() => setPicker(false)}
                  className="absolute right-0 top-9 z-20 flex gap-0.5 rounded-xl border border-editor-border-strong bg-editor-panel p-1 shadow-pop origin-top-right">
                  {REACTIONS.map((e) => (
                    <button key={e} onClick={() => { onReact(e); setPicker(false); }} aria-label={`React ${e}`}
                      className="w-9 h-9 rounded-lg text-[19px] hover:bg-editor-surface active:scale-90 transition-transform duration-100">{e}</button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <button onClick={onReply} className="icon-btn" aria-label="Reply"><CornerUpLeft size={16} /></button>
          {mineMsg && <button onClick={onEdit} className="icon-btn" aria-label="Edit"><Pencil size={15} /></button>}
          {canDelete && <button onClick={onDelete} className="icon-btn hover:!text-editor-red" aria-label="Delete"><Trash2 size={15} /></button>}
        </div>
      )}
    </div>
  );
}

function EditBox({ initial, onSave, onCancel }: { initial: string; onSave: (t: string) => void; onCancel: () => void }) {
  const [text, setText] = useState(initial);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const el = ref.current; if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, []);
  return (
    <div className="mt-1 fade-swap">
      <textarea ref={ref} value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} rows={Math.min(8, text.split("\n").length + 1)}
        onKeyDown={(e) => {
          if (e.key === "Escape") { e.preventDefault(); onCancel(); }
          if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); onSave(text); }
        }}
        className="field !h-auto py-2.5 resize-none text-[15px]" aria-label="Edit message" />
      <p className="mt-1 text-[12.5px] text-editor-faint">Enter to save · Esc to cancel</p>
    </div>
  );
}

function Composer({ org, me, replyTo, onCancelReply, onTyping, onSent }: {
  org: OrgDetail; me: User; replyTo: OrgMessage | null; onCancelReply: () => void; onTyping: () => void; onSent: (m: OrgMessage) => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [mention, setMention] = useState<{ query: string; start: number } | null>(null);
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLTextAreaElement>(null);
  const lastTyping = useRef(0);
  const caretTo = useRef<number | null>(null);

  useEffect(() => { if (replyTo) ref.current?.focus(); }, [replyTo]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
    if (caretTo.current !== null) { el.setSelectionRange(caretTo.current, caretTo.current); caretTo.current = null; }
  }, [text]);

  const candidates = useMemo(() => {
    if (!mention) return [];
    const q = mention.query.toLowerCase();
    return org.members.map((m) => m.user).filter((u) => u.id !== me.id && u.username.toLowerCase().startsWith(q)).slice(0, 6);
  }, [mention, org.members, me.id]);

  const onChange = (value: string, caret: number) => {
    setText(value);
    const before = value.slice(0, caret);
    const m = /(?:^|[^\w.@-])@([\w.-]{0,50})$/.exec(before);
    setMention(m ? { query: m[1], start: caret - m[1].length - 1 } : null);
    setActive(0);
    if (value.trim() && Date.now() - lastTyping.current > 2000) { lastTyping.current = Date.now(); onTyping(); }
  };
  const pick = (username: string) => {
    if (!mention) return;
    const caret = ref.current?.selectionStart ?? text.length;
    const next = `${text.slice(0, mention.start)}@${username} ${text.slice(caret)}`;
    caretTo.current = mention.start + username.length + 2;
    setText(next);
    setMention(null);
    ref.current?.focus();
  };

  const send = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    try {
      const r = await api.post<OrgMessage>(`/api/orgs/${org.id}/messages`, { text: body, reply_to_id: replyTo?.id ?? null });
      setText("");
      onSent(r.data);
    } catch (err) { toast.error(errMsg(err, "Message not sent.")); } finally { setBusy(false); ref.current?.focus(); }
  };

  return (
    <div className="relative border-t border-editor-border p-3 sm:p-4">
      <AnimatePresence>
        {mention && candidates.length > 0 && (
          <motion.ul key="mentions" role="listbox" variants={popVariants} initial="hidden" animate="show" exit="exit"
            className="absolute left-4 bottom-full mb-2 z-20 w-64 rounded-xl border border-editor-border-strong bg-editor-panel shadow-pop p-1 origin-bottom-left">
            {candidates.map((u, i) => (
              <li key={u.id} role="option" aria-selected={i === active}>
                <button onMouseDown={(e) => { e.preventDefault(); pick(u.username); }} onMouseEnter={() => setActive(i)}
                  className={`w-full flex items-center gap-2.5 h-10 px-2.5 rounded-lg text-[15px] text-left transition-colors ${i === active ? "bg-editor-surface" : ""}`}>
                  <Avatar user={u} size={24} /> {u.username}
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
      <AnimatePresence initial={false}>
        {replyTo && (
          <motion.div key="reply" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={smooth}
            className="overflow-hidden">
            <div className="mb-2.5 flex items-center gap-2 rounded-lg bg-editor-surface border border-editor-border px-3 py-2 text-[14px]">
              <CornerUpLeft size={14} className="text-editor-muted shrink-0" />
              <span className="text-editor-muted shrink-0">Replying to <span className="text-editor-text font-semibold">{replyTo.author.username}</span></span>
              <span className="truncate text-editor-faint">{replyTo.text}</span>
              <button onClick={onCancelReply} className="icon-btn ml-auto !w-6 !h-6" aria-label="Cancel reply"><X size={14} /></button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="flex items-end gap-2">
        <textarea ref={ref} value={text} rows={1} maxLength={4000} aria-label={`Message ${org.name}`}
          placeholder={`Message ${org.name}`}
          onChange={(e) => onChange(e.target.value, e.target.selectionStart)}
          onKeyDown={(e) => {
            if (mention && candidates.length) {
              if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % candidates.length); return; }
              if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a - 1 + candidates.length) % candidates.length); return; }
              if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); pick(candidates[active].username); return; }
              if (e.key === "Escape") { e.preventDefault(); setMention(null); return; }
            }
            if (e.key === "Escape" && replyTo) { e.preventDefault(); onCancelReply(); return; }
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
          }}
          className="field !h-auto min-h-[48px] py-3 resize-none text-[15.5px] leading-relaxed" />
        <button onClick={send} disabled={busy || !text.trim()} className="btn-primary !h-12 !w-12 !px-0 shrink-0" aria-label="Send">
          <SendHorizontal size={18} />
        </button>
      </div>
      <p className="mt-1.5 text-[12.5px] text-editor-faint hidden sm:block">Enter to send · Shift+Enter for a new line · @ to mention · Markdown works</p>
    </div>
  );
}
