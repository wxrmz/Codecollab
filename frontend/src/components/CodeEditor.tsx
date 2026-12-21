"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type * as MonacoNS from "monaco-editor";
import { toast } from "sonner";
import api, { errMsg } from "@/lib/api";
import { connectFile, MonacoBinding } from "@/lib/collab";
import { AnalysisResult, Comment, FileItem } from "@/types";
import { defineTheme, THEME } from "@/lib/monacoTheme";

const MonacoEditor = dynamic(() => import("@/lib/monaco"), { ssr: false });

type Monaco = typeof MonacoNS;
type Editor = MonacoNS.editor.IStandaloneCodeEditor;

const LANGS: Record<string, string> = {
  py: "python", java: "java", ts: "typescript", tsx: "typescript", js: "javascript", jsx: "javascript",
  mjs: "javascript", cjs: "javascript", mts: "typescript", css: "css", html: "html", json: "json", md: "markdown",
  go: "go", rs: "rust", cpp: "cpp", cc: "cpp", cxx: "cpp", hpp: "cpp", c: "c", h: "c", yml: "yaml", yaml: "yaml",
  sql: "sql", sh: "shell", txt: "plaintext",
};
const ext = (name: string) => name.split(".").pop()?.toLowerCase() ?? "";
export const languageOf = (name: string) => LANGS[ext(name)] ?? "plaintext";
export const RUN_LANGUAGES: Record<string, string> = {
  py: "Python", js: "JavaScript", mjs: "JavaScript", cjs: "JavaScript", ts: "TypeScript", mts: "TypeScript",
  java: "Java", c: "C", cpp: "C++", cc: "C++", cxx: "C++", go: "Go",
};
export const runLanguage = (name: string) => RUN_LANGUAGES[ext(name)] ?? null;

export type SaveStatus = "saved" | "saving" | "unsaved" | "error";
export type SyncStatus = "connecting" | "synced" | "offline";

export interface CodeEditorHandle {
  save: () => Promise<void>;
  getValue: () => string;
  replaceLines: (from: number, to: number, text: string) => void;
  replaceAll: (text: string) => void;
  revealLine: (line: number) => void;
  scrollToLine: (top: number) => void;
}

interface Props {
  file: FileItem;
  openFileIds: number[];
  user: { id: number; username: string };
  canEdit: boolean;
  comments: Comment[];
  analysis: AnalysisResult[];
  selectedLine: number | null;
  onLineClick: (line: number) => void;
  onRun: () => void;
  onSaved: (fileId: number) => void;
  onSaveStatus: (s: SaveStatus) => void;
  onSyncStatus: (s: SyncStatus) => void;
  onViewport?: (top: number, cursor: number) => void;
}

const SEVERITY: Record<string, number> = { error: 8, warning: 4, info: 2 };

const CodeEditor = forwardRef<CodeEditorHandle, Props>(function CodeEditor(props, ref) {
  const { file, openFileIds, user, canEdit, comments, analysis, selectedLine } = props;
  const [env, setEnv] = useState<{ monaco: Monaco; editor: Editor } | null>(null);
  const [sync, setSync] = useState<SyncStatus>("connecting");
  const cb = useRef(props);
  cb.current = props;

  const viewStates = useRef(new Map<number, MonacoNS.editor.ICodeEditorViewState | null>());
  const decorations = useRef<MonacoNS.editor.IEditorDecorationsCollection | null>(null);
  const dirty = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const current = useRef<{ fileId: number; model: MonacoNS.editor.ITextModel } | null>(null);

  const save = useCallback(async () => {
    clearTimeout(saveTimer.current);
    const cur = current.current;
    if (!cur || !dirty.current || cur.model.isDisposed()) return;
    dirty.current = false;
    cb.current.onSaveStatus("saving");
    try {
      await api.put(`/api/files/${cur.fileId}`, { content: cur.model.getValue() });
      if (current.current?.fileId === cur.fileId) cb.current.onSaveStatus(dirty.current ? "unsaved" : "saved");
      cb.current.onSaved(cur.fileId);
    } catch (e) {
      dirty.current = true;
      cb.current.onSaveStatus("error");
      toast.error(errMsg(e, "Could not save the file."));
    }
  }, []);

  useImperativeHandle(ref, () => ({
    save,
    getValue: () => current.current?.model.getValue() ?? "",
    replaceLines: (from, to, text) => {
      const ed = env?.editor, model = current.current?.model;
      if (!ed || !model || !env) return;
      const last = Math.min(to, model.getLineCount());
      ed.executeEdits("suggestion", [{
        range: new env.monaco.Range(from, 1, last, model.getLineMaxColumn(last)), text,
      }]);
    },
    replaceAll: (text) => {
      const ed = env?.editor, model = current.current?.model;
      if (!ed || !model) return;
      ed.executeEdits("restore", [{ range: model.getFullModelRange(), text }]);
    },
    revealLine: (line) => env?.editor.revealLineInCenter(line),
    scrollToLine: (top) => env?.editor.setScrollTop(env.editor.getTopForLineNumber(top), 1 ),
  }), [env, save]);

  const handleMount = (editor: Editor, monaco: Monaco) => {
    editor.onMouseDown((e) => {
      const line = e.target.position?.lineNumber;
      if (line !== undefined) cb.current.onLineClick(line);
    });
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => { save(); });
    editor.addCommand(monaco.KeyCode.F5, () => cb.current.onRun());
    decorations.current = editor.createDecorationsCollection();
    const viewport = () => {
      const top = editor.getVisibleRanges()[0]?.startLineNumber ?? 1;
      cb.current.onViewport?.(top, editor.getPosition()?.lineNumber ?? top);
    };
    editor.onDidScrollChange(viewport);
    editor.onDidChangeCursorPosition(viewport);
    setEnv({ monaco, editor });
  };

  useEffect(() => {
    if (!env) return;
    const { monaco, editor } = env;
    const uri = monaco.Uri.parse(`inmemory://file/${file.id}`);
    const model = monaco.editor.getModel(uri) ?? monaco.editor.createModel("", languageOf(file.name), uri);
    editor.setModel(model);
    editor.updateOptions({ readOnly: true });
    current.current = { fileId: file.id, model };
    dirty.current = false;
    cb.current.onSaveStatus("saved");

    let binding: MonacoBinding | null = null;
    let session: ReturnType<typeof connectFile> | null = null;
    let gen = 0, attempts = 0, alive = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const open = () => {
      const my = ++gen;
      session = connectFile(file.id, (s: SyncStatus) => {
        if (!alive || my !== gen) return;
        setSync(s);
        cb.current.onSyncStatus(s);
        if (s === "synced" && !binding && session) {
          attempts = 0;
          binding = new MonacoBinding(monaco, session, model, editor, { id: user.id, name: user.username }, () => {
            dirty.current = true;
            cb.current.onSaveStatus("unsaved");
            clearTimeout(saveTimer.current);
            saveTimer.current = setTimeout(save, 1500);
          });
          const vs = viewStates.current.get(file.id);
          if (vs) editor.restoreViewState(vs);
        } else if (s === "offline") {
          gen++;
          viewStates.current.set(file.id, editor.saveViewState());
          binding?.destroy(); binding = null;
          session?.destroy(); session = null;
          retry = setTimeout(open, Math.min(10_000, 500 * 2 ** attempts++));
        }
      });
    };
    open();

    return () => {
      alive = false;
      clearTimeout(retry);
      viewStates.current.set(file.id, editor.saveViewState());
      save();
      binding?.destroy();
      session?.destroy();
    };
  }, [env, file.id, user.id, user.username, save]);

  useEffect(() => {
    const model = current.current?.model;
    if (env && model && !model.isDisposed()) env.monaco.editor.setModelLanguage(model, languageOf(file.name));
  }, [env, file.name]);

  useEffect(() => {
    if (!env) return;
    for (const m of env.monaco.editor.getModels()) {
      if (m.uri.scheme === "inmemory" && m.uri.authority === "file" && !openFileIds.includes(Number(m.uri.path.slice(1)))) {
        viewStates.current.delete(Number(m.uri.path.slice(1)));
        m.dispose();
      }
    }
  }, [env, openFileIds]);

  useEffect(() => {
    const model = current.current?.model;
    if (!env || !model || model.isDisposed() || sync !== "synced") return;
    const lines = model.getLineCount();
    env.monaco.editor.setModelMarkers(model, "analysis", analysis
      .filter((r) => r.file_id === file.id && r.line_number <= lines)
      .map((r) => {
        const max = model.getLineMaxColumn(r.line_number);
        const col = Math.min(r.column ?? 1, max);
        return {
          severity: SEVERITY[r.severity] ?? 4,
          message: r.message, source: r.issue_type,
          startLineNumber: r.line_number, startColumn: col,
          endLineNumber: r.line_number, endColumn: r.column ? Math.min(col + 1, max) : max,
        };
      }));

    const decos: MonacoNS.editor.IModelDeltaDecoration[] = [];
    const open = new Set(comments.filter((c) => c.file_id === file.id && !c.parent_id && !c.resolved).map((c) => c.line_number));
    open.forEach((line) => {
      if (line > lines) return;
      decos.push({
        range: new env.monaco.Range(line, 1, line, 1),
        options: { isWholeLine: true, className: "comment-highlight", glyphMarginClassName: "comment-glyph",
          overviewRuler: { color: "#aaaaaa", position: 1 } },
      });
    });
    if (selectedLine && selectedLine <= lines) {
      decos.push({ range: new env.monaco.Range(selectedLine, 1, selectedLine, 1), options: { isWholeLine: true, className: "selected-highlight" } });
    }
    decorations.current?.set(decos);
  }, [env, sync, file.id, comments, analysis, selectedLine]);

  return (
    <div className="relative h-full">
      <MonacoEditor
        height="100%"
        theme={THEME}
        beforeMount={defineTheme}
        onMount={handleMount}
        loading={<div className="appear-late h-full flex items-center justify-center text-[12px] text-editor-muted"><span className="spinner mr-2" />Loading editor</div>}
        options={{
          fontSize: 13,
          fontFamily: "var(--font-mono), Menlo, monospace",
          minimap: { enabled: false },
          scrollBeyondLastLine: false,
          glyphMargin: true,
          renderLineHighlight: "all",
          overviewRulerLanes: 2,
          cursorBlinking: "phase",
          cursorStyle: "block",
          fontLigatures: false,
          smoothScrolling: true,
          tabSize: 4,
          readOnly: sync !== "synced" || !canEdit,
          scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8 },
          padding: { top: 12 },
        }}
      />
      {sync !== "synced" && (
        <div className="absolute inset-x-0 top-0 flex justify-center pointer-events-none">
          <span className="mt-3 inline-flex items-center gap-2 h-7 px-3 rounded-full border border-editor-border-strong bg-editor-panel/90 backdrop-blur text-[12px] text-editor-text shadow-pop">
            <span className={`w-1.5 h-1.5 rounded-full animate-pulse-dot ${sync === "connecting" ? "bg-editor-yellow" : "bg-editor-red"}`} />
            {sync === "connecting" ? "Connecting…" : "Offline — reconnecting"}
          </span>
        </div>
      )}
    </div>
  );
});

export default CodeEditor;
