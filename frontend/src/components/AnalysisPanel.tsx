"use client";

import { AlertTriangle, CircleCheck, Info, ScanSearch, XCircle } from "lucide-react";
import { AnalysisResult, Severity } from "@/types";

const SEV: Record<Severity, { label: string; Icon: typeof Info; text: string }> = {
  error:   { label: "Errors",   Icon: XCircle,       text: "text-editor-red" },
  warning: { label: "Warnings", Icon: AlertTriangle, text: "text-editor-yellow" },
  info:    { label: "Info",     Icon: Info,          text: "text-editor-muted" },
};

const LABELS: Record<string, string> = {
  long_function: "Long function", high_complexity: "High complexity", deep_nesting: "Deep nesting",
  duplicate_code: "Duplicate code", syntax_error: "Syntax error", parse_error: "Parse error",
};

interface Props {
  results: AnalysisResult[];
  canRun: boolean;
  running: boolean;
  hasRun: boolean;
  onRun: () => void;
  onLineSelect: (line: number) => void;
}

export default function AnalysisPanel({ results, canRun, running, hasRun, onRun, onLineSelect }: Props) {
  const count = (s: Severity) => results.filter((r) => r.severity === s).length;

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 py-3 border-b border-editor-border flex items-center gap-2">
        <div className="flex gap-1.5">
          {(Object.keys(SEV) as Severity[]).map((s) => {
            const { Icon } = SEV[s];
            return (
              <span key={s} className={`chip tabular-nums ${count(s) ? SEV[s].text : "text-editor-faint"}`} title={SEV[s].label}>
                <Icon size={12} />{count(s)}
              </span>
            );
          })}
        </div>
        {canRun && (
          <button onClick={onRun} disabled={running} className="btn-secondary ml-auto h-7 text-[12px]">
            {running ? <><span className="spinner !w-3 !h-3" /> Analysing</> : <><ScanSearch size={14} /> Analyse</>}
          </button>
        )}
      </div>
      <div className="flex-1 overflow-y-auto">
        {results.length === 0 ? (
          <div key={running ? "run" : hasRun ? "done" : "idle"} className="fade-swap py-14 px-6 text-center">
            {hasRun && !running && <CircleCheck size={22} className="mx-auto mb-3 text-editor-green" />}
            <p className="text-[13px] text-editor-muted">
              {running ? "Analysing…" : hasRun ? "No issues found" : canRun ? "Runs after every save, or press Analyse" : "No analysis yet"}
            </p>
          </div>
        ) : results.map((r) => (
          <button key={r.id} onClick={() => onLineSelect(r.line_number)}
            className="item-in w-full text-left px-4 py-2.5 border-b border-editor-border hover:bg-editor-surface transition-colors flex gap-2.5">
            {(() => { const { Icon, text } = SEV[r.severity] ?? SEV.info; return <Icon size={15} className={`shrink-0 mt-px ${text}`} />; })()}
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline gap-2">
                <span className="text-[13px] font-medium">{LABELS[r.issue_type] ?? r.issue_type}</span>
                <span className="ml-auto font-mono text-[11px] text-editor-faint">
                  L{r.line_number}{r.column ? `:${r.column}` : ""}
                </span>
              </span>
              <span className="block mt-0.5 text-[12px] text-editor-muted leading-relaxed break-words">{r.message}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
