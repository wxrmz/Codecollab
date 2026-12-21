"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { SendHorizontal } from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import Markdown from "@/components/Markdown";
import { Avatar } from "@/components/CommentPanel";
import { ChatMessage, UserRef } from "@/types";

interface Props {
  projectId: number;
  me: UserRef;
  messages: ChatMessage[];
  hasMore: boolean;
  onLoadOlder: () => void;
  onSent: (m: ChatMessage) => void;
}

export default function ChatPanel({ projectId, me, messages, hasMore, onLoadOlder, onSent }: Props) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    const el = list.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const send = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    try {
      const r = await api.post<ChatMessage>(`/api/projects/${projectId}/chat`, { text: body });
      onSent(r.data);
      setText("");
      stick.current = true;
    } catch (e) {
      toast.error(errMsg(e, "Message not sent."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full flex flex-col">
      <div ref={list} className="flex-1 min-h-0 overflow-y-auto px-3 py-3"
        onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}>
        {hasMore && <button onClick={onLoadOlder} className="btn-ghost h-7 w-full text-[12px] mb-2">Load earlier messages</button>}
        {messages.length === 0 && (
          <p className="fade-swap py-10 text-center text-[13px] text-editor-muted">No messages yet. Say hi — everyone in the project sees this.</p>
        )}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const grouped = prev && prev.author.id === m.author.id && Date.parse(m.created_at + "Z") - Date.parse(prev.created_at + "Z") < 5 * 60_000;
          const mine = m.author.id === me.id;
          return (
            <div key={m.id} className={`item-in flex gap-2.5 ${grouped ? "mt-0.5" : "mt-3 first:mt-0"}`}>
              <span className="w-6 shrink-0">{!grouped && <Avatar user={m.author} size={24} />}</span>
              <div className="min-w-0 flex-1">
                {!grouped && (
                  <div className="flex items-baseline gap-2 mb-0.5">
                    <span className={`text-[12px] font-semibold ${mine ? "text-editor-text" : ""}`}>{mine ? "You" : m.author.username}</span>
                    <span className="text-[11px] text-editor-faint">{timeAgo(m.created_at)}</span>
                  </div>
                )}
                <div className="text-[13px] leading-relaxed break-words"><Markdown text={m.text} /></div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="shrink-0 p-2 border-t border-editor-border">
        <div className="flex items-end gap-1.5 rounded-xl border border-editor-border bg-editor-bg focus-within:border-editor-border-strong transition-colors">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={Math.min(5, text.split("\n").length)} maxLength={4000}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}
            placeholder="Message the team — @name to mention" aria-label="Chat message"
            className="flex-1 bg-transparent resize-none px-3 py-2 text-[13px] outline-none placeholder-editor-faint" />
          <button onClick={send} disabled={busy || !text.trim()} className="icon-btn m-1" aria-label="Send message"><SendHorizontal size={15} /></button>
        </div>
        <p className="mt-1 px-1 text-[11px] text-editor-faint">Enter to send · Shift+Enter for a new line</p>
      </div>
    </div>
  );
}
