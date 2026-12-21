"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { Eraser, Square, TerminalSquare, X } from "lucide-react";
import type { Terminal as XTerm } from "@xterm/xterm";
import type { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { TerminalState } from "@/types";

export interface SharedTerminalHandle {
  reset: (text: string) => void;
  write: (text: string) => void;
  size: () => { cols: number; rows: number };
}

interface Props {
  state: Omit<TerminalState, "output"> | null;
  canType: boolean;
  canStop: boolean;
  onInput: (data: string) => void;
  onStop: () => void;
  onClose: () => void;
}

const SharedTerminal = forwardRef<SharedTerminalHandle, Props>(function SharedTerminal(p, ref) {
  const host = useRef<HTMLDivElement>(null);
  const term = useRef<XTerm | null>(null);
  const fit = useRef<FitAddon | null>(null);
  const queue = useRef<string[]>([]);
  const cb = useRef(p);
  cb.current = p;

  useImperativeHandle(ref, () => ({
    reset: (text) => {
      if (!term.current) { queue.current = [text]; return; }
      term.current.reset();
      term.current.write(text);
    },
    write: (text) => { if (term.current) term.current.write(text); else queue.current.push(text); },
    size: () => ({ cols: term.current?.cols ?? 100, rows: term.current?.rows ?? 24 }),
  }), []);

  useEffect(() => {
    let disposed = false;
    let ro: ResizeObserver | undefined;
    (async () => {
      const [{ Terminal }, { FitAddon }] = await Promise.all([import("@xterm/xterm"), import("@xterm/addon-fit"), document.fonts.ready]);
      if (disposed || !host.current) return;
      const mono = getComputedStyle(document.body).getPropertyValue("--font-mono").trim();
      const t = new Terminal({
        fontFamily: `${mono ? `${mono}, ` : ""}Menlo, monospace`, fontSize: 12, lineHeight: 1.25, cursorBlink: true,
        convertEol: false, scrollback: 5000, allowProposedApi: false,
        theme: { background: "#0b0b0b", foreground: "#e6e6e6", cursor: "#ffffff", selectionBackground: "#ffffff33",
          black: "#1a1a1a", brightBlack: "#6b6b6b" },
      });
      const f = new FitAddon();
      t.loadAddon(f);
      t.open(host.current);
      f.fit();
      t.onData((d) => { if (cb.current.canType && cb.current.state?.running) cb.current.onInput(d); });
      term.current = t; fit.current = f;
      for (const chunk of queue.current) t.write(chunk);
      queue.current = [];
      ro = new ResizeObserver(() => { try { f.fit(); } catch {} });
      ro.observe(host.current);
    })();
    return () => { disposed = true; ro?.disconnect(); term.current?.dispose(); term.current = null; };
  }, []);

  const s = p.state;
  const typing = p.canType && s?.running && s.session;
  useEffect(() => {
    if (term.current) term.current.options.disableStdin = !typing;
    if (typing) term.current?.focus();
  }, [typing]);

  return (
    <div className="flex flex-col h-full bg-[#0b0b0b]">
      <div className="shrink-0 h-9 flex items-center gap-2 px-3 border-b border-editor-border bg-editor-panel">
        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium"><TerminalSquare size={14} /> Terminal</span>
        <span className="chip !h-5 !text-[11px]">shared</span>
        <span className="min-w-0 truncate text-[12px] text-editor-muted">
          {s?.running ? (
            <span className="inline-flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-editor-green animate-pulse-dot" />
              {s.file_name} · {s.started_by?.username}{typing ? " · type to send input" : ""}</span>
          ) : s?.file_name ? (
            <span className={s.exit_code === 0 ? "text-editor-green" : "text-editor-red"}>{s.file_name} · exit {s.exit_code ?? "?"}{s.duration_ms !== null ? ` · ${s.duration_ms} ms` : ""}</span>
          ) : "Press Run or F5 — everyone in the project sees the output"}
        </span>
        <span className="ml-auto" />
        {s?.running && p.canStop && (
          <button onClick={p.onStop} className="btn-ghost h-6 px-2 text-[12px]" title="Stop the program"><Square size={11} fill="currentColor" /> Stop</button>
        )}
        <button onClick={() => term.current?.clear()} className="btn-ghost h-6 px-2 text-[12px]" title="Clear your view"><Eraser size={13} /> Clear</button>
        <button onClick={p.onClose} className="icon-btn !w-6 !h-6" aria-label="Close terminal panel"><X size={14} /></button>
      </div>
      <div ref={host} className="flex-1 min-h-0 px-2 py-1.5" aria-label="Shared terminal" />
    </div>
  );
});

export default SharedTerminal;
