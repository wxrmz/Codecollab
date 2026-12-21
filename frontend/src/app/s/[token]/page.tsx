"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import { Eye, FileCode2, Link2Off } from "lucide-react";
import api from "@/lib/api";
import { Mark } from "@/components/ui/Chrome";
import { languageOf } from "@/components/CodeEditor";
import { defineTheme, THEME } from "@/lib/monacoTheme";
import { PublicProject } from "@/types";

const Editor = dynamic(() => import("@/lib/monaco"), { ssr: false });

export default function SharedProjectPage() {
  const { token } = useParams<{ token: string }>();
  const [project, setProject] = useState<PublicProject | null>(null);
  const [missing, setMissing] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const [content, setContent] = useState<string | null>(null);

  useEffect(() => {
    api.get<PublicProject>(`/api/public/${encodeURIComponent(token)}`).then((r) => {
      setProject(r.data);
      document.title = `${r.data.name} · CodeCollab`;
      const readme = r.data.files.find((f) => /^readme\.md$/i.test(f.name));
      setActive((readme ?? r.data.files[0])?.id ?? null);
    }).catch(() => setMissing(true));
  }, [token]);

  useEffect(() => {
    if (active === null) return;
    setContent(null);
    let stale = false;
    api.get<{ content: string }>(`/api/public/${encodeURIComponent(token)}/files/${active}`)
      .then((r) => { if (!stale) setContent(r.data.content); }).catch(() => { if (!stale) setContent(""); });
    return () => { stale = true; };
  }, [token, active]);

  const file = useMemo(() => project?.files.find((f) => f.id === active) ?? null, [project, active]);

  if (missing) {
    return (
      <div className="h-screen flex flex-col items-center justify-center gap-2 text-center px-4">
        <span className="inline-flex w-12 h-12 items-center justify-center rounded-2xl border border-editor-border-strong bg-editor-surface mb-3"><Link2Off size={22} /></span>
        <p className="text-[16px] font-semibold">This link does not work</p>
        <p className="text-[13px] text-editor-muted">It was turned off or replaced by the project owner.</p>
        <Link href="/" className="btn-secondary mt-4">Go to CodeCollab</Link>
      </div>
    );
  }
  if (!project) return <div className="h-screen flex items-center justify-center text-[13px] text-editor-muted"><span className="appear-late inline-flex items-center"><span className="spinner mr-2" />Loading</span></div>;

  return (
    <div className="h-screen flex flex-col bg-editor-bg text-editor-text">
      <header className="shrink-0 h-12 flex items-center gap-2.5 px-3 border-b border-editor-border bg-editor-panel">
        <Link href="/" aria-label="CodeCollab"><Mark size={26} /></Link>
        <span className="text-[14px] font-semibold truncate min-w-0">{project.name}</span>
        <span className="chip shrink-0"><Eye size={12} /> Read only</span>
        <Link href="/register" className="btn-secondary ml-auto shrink-0"><span className="sm:hidden">Join</span><span className="max-sm:hidden">Collaborate on CodeCollab</span></Link>
      </header>
      <div className="flex-1 min-h-0 flex max-md:flex-col">
        <nav className="w-64 shrink-0 border-r border-editor-border bg-editor-panel overflow-y-auto py-2 max-md:w-full max-md:h-48 max-md:border-r-0 max-md:border-b" aria-label="Files">
          {project.files.length === 0 && <p className="fade-swap px-4 py-6 text-[13px] text-editor-muted">No files.</p>}
          {project.files.map((f) => (
            <button key={f.id} onClick={() => setActive(f.id)} aria-current={f.id === active}
              className={`w-full flex items-center gap-2 h-8 px-4 text-left text-[13px] ${f.id === active ? "bg-editor-surface text-editor-text" : "text-editor-muted hover:text-editor-text"}`}>
              <FileCode2 size={14} className="shrink-0" /><span className="truncate" title={f.name}>{f.name}</span>
            </button>
          ))}
        </nav>
        <main className="flex-1 min-w-0 min-h-0 flex flex-col">
          {file && <div className="shrink-0 h-9 flex items-center px-4 border-b border-editor-border text-[12px] text-editor-muted font-mono">{file.name}</div>}
          <div className="flex-1 min-h-0">
            {file && content !== null ? (
              <Editor key={file.id} value={content} language={languageOf(file.name)} theme={THEME} beforeMount={defineTheme}
                options={{ readOnly: true, domReadOnly: true, fontSize: 13, minimap: { enabled: false }, scrollBeyondLastLine: false,
                  fontFamily: "var(--font-mono), Menlo, monospace", padding: { top: 12 } }} />
            ) : file ? <div className="h-full flex items-center justify-center appear-late"><span className="spinner" /></div> : null}
          </div>
        </main>
      </div>
    </div>
  );
}
