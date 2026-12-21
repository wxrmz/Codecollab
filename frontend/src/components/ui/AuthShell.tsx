import Link from "next/link";
import { ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import { TopBar } from "@/components/ui/Chrome";
import GlyphField from "@/components/ui/GlyphField";

const SESSION = [
  "$ codecollab open habit-tracker",
  "● alice joined · editing main.py",
  "● bob joined · editing stats.py",
  "▸ run main.py · shared terminal",
  "✓ carol approved the project",
];

export function AuthShell({ title, subtitle, error, children, footer }: {
  title: string; subtitle: string; error: string; children: ReactNode; footer: ReactNode;
}) {
  return (
    <div className="roomy min-h-screen flex flex-col">
      <TopBar />
      <main className="flex-1 grid lg:grid-cols-2">
        <div className="flex items-center justify-center px-5 py-10">
          <div className="w-full max-w-[420px] rise">
            <h1 className="text-[38px] font-semibold tracking-[-0.03em] leading-tight">{title}</h1>
            <p className="mt-2 text-[18px] text-editor-muted">{subtitle}</p>
            <div className="mt-8">
              {error && (
                <p role="alert" className="item-in mb-5 flex items-start gap-2 rounded-xl border border-editor-red/30 bg-editor-red/10 px-4 py-3 text-[14px] text-editor-red">
                  <AlertCircle size={16} className="mt-0.5 shrink-0" />{error}
                </p>
              )}
              {children}
            </div>
            <p className="text-[16px] text-editor-muted mt-7">{footer}</p>
          </div>
        </div>

        <aside aria-hidden className="relative hidden lg:flex items-center justify-center border-l border-editor-border bg-editor-panel overflow-hidden">
          <div className="absolute inset-0"><GlyphField intensity={0.9} /></div>
          <div className="absolute inset-0" style={{ background: "radial-gradient(ellipse 55% 45% at 50% 50%, rgba(20,20,20,0.9), transparent 75%)" }} />
          <div className="relative w-[440px] rounded-2xl border border-editor-border-strong bg-editor-bg/90 shadow-pop backdrop-blur overflow-hidden">
            <div className="h-11 flex items-center gap-2 px-4 border-b border-editor-border">
              <span className="flex gap-1.5">{[0, 1, 2].map((i) => <span key={i} className="w-2.5 h-2.5 rounded-full bg-editor-border-strong" />)}</span>
              <span className="ml-2 text-[13px] text-editor-muted">habit-tracker</span>
              <span className="ml-auto flex -space-x-1.5">
                {["A", "B", "C"].map((x) => <span key={x} className="w-6 h-6 rounded-full border-2 border-editor-bg bg-editor-raised text-[10px] font-semibold flex items-center justify-center">{x}</span>)}
              </span>
            </div>
            <div className="px-5 py-4 font-mono text-[13.5px] leading-[26px] text-[#cfcfcf]">
              {SESSION.map((l, i) => (
                <div key={l} className={`print-line ${l.startsWith("✓") ? "text-editor-green" : ""}`} style={{ animationDelay: `${i * 0.35}s` }}>{l}</div>
              ))}
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}

export function Field({ id, label, hint, ...input }: { id: string; label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label htmlFor={id} className="block text-[16px] font-medium text-editor-text mb-2">{label}</label>
      <input id={id} {...input} className="field h-12" aria-describedby={hint ? `${id}-hint` : undefined} />
      {hint && <p id={`${id}-hint`} className="mt-1.5 text-[14px] text-editor-muted">{hint}</p>}
    </div>
  );
}

export function AuthLink({ href, children }: { href: string; children: ReactNode }) {
  return <Link href={href} className="font-medium text-editor-text underline decoration-editor-faint underline-offset-4 hover:decoration-editor-text">{children}</Link>;
}
