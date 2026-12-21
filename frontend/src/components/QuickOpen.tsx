"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CornerDownLeft, FileCode2, Search } from "lucide-react";
import { FileItem } from "@/types";

function score(name: string, q: string): number | null {
  const n = name.toLowerCase();
  let pos = -1, gaps = 0;
  for (const ch of q.toLowerCase()) {
    const i = n.indexOf(ch, pos + 1);
    if (i < 0) return null;
    gaps += i - pos - 1;
    pos = i;
  }
  return gaps;
}

export default function QuickOpen({ files, onPick, onClose }: { files: FileItem[]; onPick: (f: FileItem) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const list = useRef<HTMLUListElement>(null);

  const matches = useMemo(() => files
    .map((f) => ({ f, s: score(f.name, q) }))
    .filter((m): m is { f: FileItem; s: number } => m.s !== null)
    .sort((a, b) => a.s - b.s || a.f.name.localeCompare(b.f.name))
    .slice(0, 50), [files, q]);

  useEffect(() => setActive(0), [q]);
  useEffect(() => { list.current?.children[active]?.scrollIntoView({ block: "nearest" }); }, [active]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, matches.length - 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    if (e.key === "Enter" && matches[active]) onPick(matches[active].f);
    if (e.key === "Escape") onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-center items-start pt-[12vh] bg-black/50 backdrop-blur-[2px]" onMouseDown={onClose}>
      <div role="dialog" aria-label="Go to file" onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-xl mx-4 rounded-2xl border border-editor-border-strong bg-editor-panel shadow-pop overflow-hidden">
        <div className="flex items-center border-b border-editor-border pl-4">
        <Search size={16} className="text-editor-faint shrink-0" aria-hidden />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey}
          placeholder="Go to file…" aria-label="File name"
          role="combobox" aria-expanded="true" aria-controls="quickopen-list" aria-activedescendant={`qo-${active}`}
          className="w-full bg-transparent px-3 h-12 text-[14px] !outline-none placeholder-editor-faint" />
        <kbd className="kbd mr-3">Esc</kbd>
        </div>
        <ul id="quickopen-list" ref={list} role="listbox" className="max-h-80 overflow-y-auto p-1.5">
          {matches.length === 0 && <li className="px-3 py-6 text-center text-[13px] text-editor-muted">No matching files</li>}
          {matches.map(({ f }, i) => {
            const slash = f.name.lastIndexOf("/");
            return (
              <li key={f.id} id={`qo-${i}`} role="option" aria-selected={i === active}
                onMouseMove={() => setActive(i)} onClick={() => onPick(f)}
                className={`px-3 h-9 rounded-lg cursor-pointer flex items-center gap-2.5 ${i === active ? "bg-editor-raised" : ""}`}>
                <FileCode2 size={15} className={i === active ? "text-editor-text" : "text-editor-faint"} />
                <span className="text-[13px] font-medium">{f.name.slice(slash + 1)}</span>
                {slash > 0 && <span className="text-[12px] truncate text-editor-muted">{f.name.slice(0, slash)}</span>}
                {i === active && <CornerDownLeft size={13} className="ml-auto shrink-0 text-editor-muted" />}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
