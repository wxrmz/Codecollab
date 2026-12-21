"use client";

import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import api, { errMsg } from "@/lib/api";
import { SearchHit } from "@/types";

export default function SearchPanel({ projectId, onOpen }: { projectId: number; onOpen: (fileId: number, line: number) => void }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setHits(null); setError(""); return; }
    const t = setTimeout(() => {
      api.get<SearchHit[]>(`/api/projects/${projectId}/search`, { params: { q: term } })
        .then((r) => { setHits(r.data); setError(""); })
        .catch((e) => setError(errMsg(e, "Search failed.")));
    }, 250);
    return () => clearTimeout(t);
  }, [q, projectId]);

  const groups = new Map<number, SearchHit[]>();
  hits?.forEach((h) => groups.set(h.file_id, [...(groups.get(h.file_id) ?? []), h]));

  return (
    <div className="flex flex-col h-full">
      <div className="p-2.5 relative">
        <Search size={14} className="absolute left-5 top-1/2 -translate-y-1/2 text-editor-faint pointer-events-none" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search in files…"
          aria-label="Search in project files" maxLength={200} className="field h-8 !pl-8" />
      </div>
      <div className="flex-1 overflow-y-auto pb-2">
        {error && <p className="fade-swap px-3 text-[12px] text-editor-red">{error}</p>}
        {hits && hits.length === 0 && <p className="fade-swap px-4 py-6 text-center text-[13px] text-editor-muted">No results</p>}
        {hits && hits.length >= 200 && <p className="px-3 pb-1 text-[11px] text-editor-muted">First 200 results</p>}
        {Array.from(groups.entries()).map(([fid, list]) => (
          <div key={fid} className="item-in mb-1">
            <div className="px-4 py-1 flex items-center gap-2 text-[12px] font-medium truncate" title={list[0].name}>
              <span className="truncate">{list[0].name}</span><span className="chip !h-4 !px-1.5 !text-[10px]">{list.length}</span>
            </div>
            {list.map((h) => (
              <button key={`${h.line}`} onClick={() => onOpen(fid, h.line)}
                className="w-[calc(100%-12px)] mx-1.5 rounded-md text-left pl-3 pr-2 py-1 flex gap-2 hover:bg-editor-surface transition-colors">
                <span className="text-[11px] font-mono text-editor-faint w-7 shrink-0 text-right">{h.line}</span>
                <span className="text-[12px] font-mono truncate text-editor-muted">{h.text.trim()}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
