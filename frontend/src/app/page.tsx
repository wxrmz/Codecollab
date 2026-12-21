"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight, Building2, Check, FileCode2, FolderGit2, GitMerge, LogOut, MessageCircle, MessageSquareText,
  Link2, Plus, Share2, TerminalSquare, Users, RotateCw,
} from "lucide-react";
import { Org, Project } from "@/types";
import { useAuth } from "@/context/AuthContext";
import CreateProjectModal from "@/components/CreateProjectModal";
import api, { errMsg } from "@/lib/api";
import { toast } from "sonner";
import CreateOrgModal from "@/components/CreateOrgModal";
import ProjectBoard, { useProjectActions } from "@/components/ProjectBoard";
import { itemVariants, layoutSpring, quick, smooth } from "@/lib/motion";
import { Avatar, Mark, Spinner, TopBar } from "@/components/ui/Chrome";
import OrgAvatar from "@/components/ui/OrgAvatar";
import NotificationBell from "@/components/NotificationBell";
import GlyphField from "@/components/ui/GlyphField";

const ROLES = ["Viewer", "Reviewer", "Editor", "Owner"];
const RIGHTS: [string, number][] = [
  ["Read code, comments and chat", 0],
  ["Comment, suggest fixes, review", 1],
  ["Edit files, run code, merge changes", 2],
  ["Invite members, share, delete", 3],
];

const TYPED = 'print("Tip: a streak survives until midnight.")';

function useTyping(text: string, ref: React.RefObject<HTMLElement | null>) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setN(text.length); return; }
    let visible = true, i = 0, dir = 1, timer = 0;
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    if (ref.current) io.observe(ref.current);
    const step = () => {
      if (visible) {
        i += dir;
        if (i >= text.length) { i = text.length; dir = -1; setN(i); timer = window.setTimeout(step, 3200); return; }
        if (i <= 0) { i = 0; dir = 1; setN(0); timer = window.setTimeout(step, 1100); return; }
        setN(i);
      }
      timer = window.setTimeout(step, dir > 0 ? 45 + Math.random() * 55 : 14);
    };
    timer = window.setTimeout(step, 900);
    return () => { clearTimeout(timer); io.disconnect(); };
  }, [text, ref]);
  return n;
}

const kw = (s: string) => <span className="text-white font-semibold">{s}</span>;
const str = (s: string) => <span className="text-[#a8a8a8]">{s}</span>;

function ProductShot() {
  const ref = useRef<HTMLDivElement>(null);
  const n = useTyping(TYPED, ref);
  const typed = TYPED.slice(0, n);
  const done = n === TYPED.length;
  const code: [number, React.ReactNode][] = [
    [5, <>{kw("def")} main() -&gt; {kw("None")}:</>],
    [6, <>    store = Store.sample()</>],
    [7, <>    print({str('"Habit tracker. Type a habit to log it."')})</>],
    [8, <>    print(summary(store))</>],
    [9, null],
    [10, <>    {kw("while")} {kw("True")}:</>],
    [11, <>        name = input({str('"\\nlog> "')}).strip()</>],
    [12, <>        {kw("if not")} name:</>],
    [13, <>            {kw("break")}</>],
  ];
  return (
    <div ref={ref} className="rounded-2xl border border-editor-border-strong bg-editor-panel shadow-pop overflow-hidden text-left" aria-hidden>
      <div className="h-10 flex items-center gap-3 px-4 border-b border-editor-border bg-editor-bg/60">
        <Mark size={18} />
        <span className="text-[13.5px] text-editor-muted truncate">habit-tracker / <span className="text-editor-text">main.py</span></span>
        <span className="ml-auto flex -space-x-1.5">
          {["A", "B", "C"].map((x) => <span key={x} className="w-5 h-5 rounded-full border-2 border-editor-panel bg-editor-raised text-[10px] font-semibold flex items-center justify-center">{x}</span>)}
        </span>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-[180px_minmax(0,1fr)_300px]">
        <div className="hidden md:block border-r border-editor-border p-2 text-[13.5px]">
          {([["tracker", 0, true], ["__init__.py", 1], ["stats.py", 1], ["store.py", 1], ["main.py", 0, false, true], ["README.md", 0]] as [string, number, boolean?, boolean?][]).map(([name, depth, dir, active]) => (
            <div key={name} className={`flex items-center gap-2 h-7 px-2 rounded-md ${active ? "bg-editor-surface text-editor-text" : "text-editor-muted"}`} style={{ paddingLeft: 8 + depth * 14 }}>
              {dir ? <FolderGit2 size={13} /> : <FileCode2 size={13} />}{name}
            </div>
          ))}
        </div>
        <div className="min-w-0 flex flex-col">
          <div className="font-mono text-[14px] leading-[25px] py-4 overflow-hidden">
            {code.map(([line, c]) => (
              <div key={line} className={`flex pr-3 ${line === 9 ? "bg-white/[0.04]" : ""}`}>
                <span className="w-10 shrink-0 text-right pr-3 text-editor-faint select-none">{line}</span>
                {c !== null ? <span className="whitespace-pre text-[#cfcfcf] min-w-0">{c}</span> : (
                  <span className="whitespace-pre text-[#cfcfcf] min-w-0 relative">
                    {"    "}{typed.startsWith("print(") ? <>print(<span className="text-[#a8a8a8]">{typed.slice(6)}</span></> : typed}
                    <span className="relative inline-block w-0 align-top">
                      <span className="absolute left-0 top-[3px] w-[2px] h-4 bg-editor-green" />
                      <span className="absolute left-2 top-[5px] px-1 rounded-sm whitespace-nowrap bg-editor-green text-[#0f1f17] text-[11px] font-sans font-semibold leading-[14px]">bob</span>
                    </span>
                  </span>
                )}
              </div>
            ))}
          </div>
          <div className="mt-auto border-t border-editor-border bg-editor-bg font-mono text-[13px] leading-[19px] px-3 py-2.5">
            <div className="flex items-center gap-2 text-[12.5px] text-editor-muted font-sans mb-1">
              <TerminalSquare size={12} /> Terminal <span className="chip !h-4 !px-1.5 !text-[11px]">shared</span>
              <span className="text-editor-faint">main.py · started by alice</span>
            </div>
            <div className="text-[#cfcfcf]">read{"     "}##### 5</div>
            <div className="text-[#cfcfcf]">run{"      "}## 2</div>
            <div className={`transition-opacity duration-300 ${done ? "opacity-100" : "opacity-0"}`}>Tip: a streak survives until midnight.</div>
            <div className="text-[#cfcfcf]">log&gt; <span className="inline-block w-[7px] h-[13px] align-[-2px] bg-editor-text mark-cursor" /></div>
          </div>
        </div>
        <div className="border-t md:border-t-0 md:border-l border-editor-border p-3">
          <div className="rounded-xl border border-editor-border bg-editor-bg p-3">
            <div className="flex items-center gap-2 mb-2">
              <span className="w-6 h-6 rounded-full bg-editor-raised text-[11px] font-semibold flex items-center justify-center">C</span>
              <span className="text-[13.5px] font-semibold">carol</span>
              <span className="text-[12.5px] text-editor-faint">line 11 · now</span>
            </div>
            <p className="text-[13.5px] text-editor-text leading-relaxed"><code className="font-mono text-[12.5px] px-1 rounded bg-editor-surface border border-editor-border">input()</code> raises EOFError when stdin closes. Catch it so the program exits cleanly.</p>
            <div className="mt-2.5 rounded-lg border border-editor-green/30 bg-editor-green/[0.07] overflow-hidden">
              <div className="px-2 py-1 text-[11px] font-medium text-editor-green border-b border-editor-green/20">Suggested change</div>
              <div className="px-2 py-1.5 font-mono text-[12.5px] text-editor-green whitespace-nowrap overflow-hidden">except EOFError: break</div>
            </div>
            <div className="mt-2.5 flex gap-1.5">
              <span className="h-6 px-2.5 rounded-md bg-white text-[#111] text-[12.5px] font-semibold flex items-center gap-1"><Check size={11} /> Apply</span>
              <span className="h-6 px-2.5 rounded-md border border-editor-border-strong text-[12.5px] text-editor-muted flex items-center">Reply</span>
            </div>
          </div>
          <div className="mt-3 rounded-xl border border-editor-border p-3 flex items-center gap-2">
            <GitMerge size={13} className="text-editor-muted shrink-0" />
            <span className="text-[13.5px] truncate"><span className="font-semibold">alice</span> <span className="text-editor-muted">merged &ldquo;README: list next ideas&rdquo;</span></span>
          </div>
        </div>
      </div>
    </div>
  );
}

function Github({ size = 16 }: { size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 16 16" fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

function Visual({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div aria-hidden className={`relative h-52 rounded-xl border border-editor-border bg-editor-bg overflow-hidden ${className}`}>{children}</div>
  );
}

function Feature({ title, desc, icon: Icon, children, wide }: {
  title: string; desc: string; icon: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>; children: React.ReactNode; wide?: boolean;
}) {
  return (
    <li className={`lift card p-3 pb-6 hover:border-editor-border-strong ${wide ? "lg:col-span-2" : ""}`}>
      {children}
      <h3 className="mt-6 px-3 flex items-center gap-3 text-[21px] font-semibold tracking-tight"><Icon size={21} strokeWidth={1.8} className="text-editor-muted" />{title}</h3>
      <p className="mt-2.5 px-3 text-[17px] text-editor-muted leading-relaxed max-w-md">{desc}</p>
    </li>
  );
}

const mono = "font-mono text-[14px] leading-[24px]";

function CursorTag({ name, color, inline }: { name: string; color: string; inline?: boolean }) {
  return (
    <span className="relative inline-block w-0 align-top">
      <span className="absolute left-0 top-[3px] w-[2px] h-4" style={{ background: color }} />
      <span className={`absolute ${inline ? "left-2 top-[4px]" : "left-0 -top-[16px]"} px-1 rounded-sm text-[10px] font-sans font-semibold leading-[14px] text-[#111] whitespace-nowrap`} style={{ background: color }}>{name}</span>
    </span>
  );
}

function Features() {
  return (
    <ul className="grid gap-4 lg:grid-cols-3">
      <Feature wide icon={Users} title="Live co-editing" desc="Everyone types in the same file with named cursors. Click a teammate's avatar to follow their file and scroll.">
        <Visual>
          <div className={`${mono} p-5 text-[#cfcfcf]`}>
            <div><span className="text-white font-semibold">def</span> streak(store, habit):</div>
            <div>{"    "}day = date.today()<CursorTag name="alice" color="#f5f5f5" inline /></div>
            <div>{"    "}<span className="text-white font-semibold">while</span> store.done_on(habit, day):</div>
            <div>{"        "}count += 1</div>
            <div>{"        "}day -= timedelta(<CursorTag name="bob" color="#5fbf8f" />days=1)</div>
            <div>{"    "}<span className="text-white font-semibold">return</span> count<span className="inline-block w-[7px] h-[14px] align-[-2px] ml-0.5 bg-editor-text mark-cursor" /></div>
          </div>
          <div className="absolute right-4 top-4 flex -space-x-1.5">
            {["A", "B", "C"].map((x) => <span key={x} className="w-7 h-7 rounded-full border-2 border-editor-bg bg-editor-raised text-[12.5px] font-semibold flex items-center justify-center">{x}</span>)}
          </div>
        </Visual>
      </Feature>

      <Feature icon={TerminalSquare} title="Shared terminal" desc="Run the project in Python, JS, TypeScript, Java, C, C++ or Go. Everyone sees the output and can type into it.">
        <Visual>
          <div className="h-9 flex items-center gap-2 px-4 border-b border-editor-border text-[13.5px] text-editor-muted">
            <TerminalSquare size={13} /> Terminal <span className="chip !h-5 !text-[12px]">shared</span>
          </div>
          <div className={`${mono} px-4 py-3 text-[#cfcfcf]`}>
            {["$ python main.py", "read     ##### 5", "run      ## 2", "log> stretch", "+ stretch: 1-day streak"].map((l, i) => (
              <div key={l} className="print-line" style={{ animationDelay: `${i * 0.35}s` }}>{l}</div>
            ))}
          </div>
        </Visual>
      </Feature>

      <Feature icon={MessageSquareText} title="Line comments" desc="Threads on any line with Markdown, @mentions and suggested fixes the author applies in one click.">
        <Visual className="p-4">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-editor-raised text-[10px] font-semibold flex items-center justify-center">C</span>
            <span className="text-[14.5px] font-semibold">carol</span><span className="text-[13.5px] text-editor-faint">line 21</span>
          </div>
          <p className="mt-2 text-[14.5px] leading-relaxed"><span className="font-semibold text-white bg-white/10 rounded px-1">@bob</span> streak runs twice per habit. Compute it once.</p>
          <div className="mt-3 rounded-lg border border-editor-green/30 bg-editor-green/[0.07]">
            <div className="px-2.5 py-1 text-[12.5px] text-editor-green border-b border-editor-green/20 flex items-center justify-between">Suggested change
              <span className="h-5 px-2 rounded bg-white text-[#111] text-[12px] font-semibold flex items-center gap-1"><Check size={10} /> Apply</span>
            </div>
            <div className="px-2.5 py-1.5 font-mono text-[13px] text-editor-green truncate">+ for h, n in counted(rows)</div>
          </div>
        </Visual>
      </Feature>

      <Feature wide icon={GitMerge} title="Change proposals" desc="Bundle edits to several files, review the diff side by side and merge in one click. Conflicts are caught first.">
        <Visual>
          <div className="h-10 flex items-center gap-3 px-4 border-b border-editor-border">
            <span className="text-[14.5px] font-semibold truncate">Cache streaks in summary</span>
            <span className="chip shrink-0">2 files</span>
            <span className="text-[13.5px] font-mono text-editor-green">+4</span><span className="text-[13.5px] font-mono text-editor-red -ml-1.5">−2</span>
            <span className="ml-auto h-7 px-3 rounded-md bg-white text-[#111] text-[13.5px] font-semibold flex items-center gap-1.5 shrink-0"><GitMerge size={12} /> Merge</span>
          </div>
          <div className={`${mono} grid grid-cols-2 divide-x divide-editor-border`}>
            <div className="py-2">
              <div className="px-4 text-editor-muted">rows = sorted(store.days)</div>
              <div className="px-4 bg-editor-red/[0.09] text-editor-red/90">- key=lambda h: -streak(store, h)</div>
              <div className="px-4 bg-editor-red/[0.09] text-editor-red/90">- streak(store, h)</div>
              <div className="px-4 text-editor-muted">return &quot;\n&quot;.join(lines)</div>
            </div>
            <div className="py-2">
              <div className="px-4 text-editor-muted">rows = sorted(store.days)</div>
              <div className="px-4 bg-editor-green/[0.09] text-editor-green">+ counted = {"{"}h: streak(store, h){"}"}</div>
              <div className="px-4 bg-editor-green/[0.09] text-editor-green">+ key=lambda h: -counted[h]</div>
              <div className="px-4 text-editor-muted">return &quot;\n&quot;.join(lines)</div>
            </div>
          </div>
        </Visual>
      </Feature>

      <Feature icon={MessageCircle} title="Chat and activity" desc="A project chat, a notification center and a feed of every merge, upload, review and push.">
        <Visual className="p-4 flex flex-col gap-3">
          {[["A", "alice", "merged “README: list next ideas”"], ["M", "mark", "approved the project"], ["B", "bob", "pushed 3 files to GitHub"]].map(([a, n, t]) => (
            <div key={n} className="flex items-center gap-2.5 text-[14.5px] min-w-0">
              <span className="w-7 h-7 shrink-0 rounded-full bg-editor-raised text-[12.5px] font-semibold flex items-center justify-center">{a}</span>
              <span className="truncate"><span className="font-semibold">{n}</span> <span className="text-editor-muted">{t}</span></span>
            </div>
          ))}
          <div className="mt-auto h-9 rounded-lg border border-editor-border-strong px-3 flex items-center text-[14.5px] text-editor-faint">Message the team</div>
        </Visual>
      </Feature>

      <Feature wide icon={Share2} title="Share and ship" desc="Download a .zip, push a commit to GitHub, or hand out a read-only link that needs no account.">
        <Visual className="p-5 grid sm:grid-cols-2 gap-4 content-center">
          <div className="rounded-xl border border-editor-border-strong bg-editor-panel p-4">
            <div className="flex items-center gap-2 text-[14.5px] font-semibold"><Link2 size={14} /> Read-only link</div>
            <div className="mt-3 h-9 rounded-lg border border-editor-border bg-editor-bg px-3 flex items-center font-mono text-[13.5px] text-editor-muted truncate">codecollab.app/s/k3Jx9…</div>
            <div className="mt-2 text-[13.5px] text-editor-faint">Anyone with the link can read</div>
          </div>
          <div className="rounded-xl border border-editor-border-strong bg-editor-panel p-4">
            <div className="flex items-center gap-2 text-[14.5px] font-semibold"><Github size={14} /> Push to GitHub</div>
            <div className="mt-3 text-[14px] text-editor-muted font-mono truncate">habit-tracker → main</div>
            <div className="mt-2 flex items-center gap-1.5 text-[14px] text-editor-green"><Check size={13} /> Pushed 6 files</div>
          </div>
        </Visual>
      </Feature>
    </ul>
  );
}

const STEPS: [string, string, string][] = [
  ["Start", "Pick a template for one of seven languages, or drop in a folder or a .zip.", "python · node · go"],
  ["Invite", "Add teammates by username and pick a role for each: viewer, reviewer, editor or owner.", "@bob → editor"],
  ["Ship", "Review the change, merge it, then push to GitHub or share a read-only link.", "merged · pushed"],
];

const LANGS = ["Python", "JavaScript", "TypeScript", "Java", "C", "C++", "Go"];

function LandingPage() {
  return (
    <div className="roomy min-h-screen flex flex-col relative overflow-x-clip">
      <TopBar>
        <Link href="/login" className="btn-ghost max-sm:hidden">Sign in</Link>
        <Link href="/register" className="btn-primary !h-9 !px-3.5 !text-[15px] !rounded-[9px]">Get started</Link>
      </TopBar>

      <main className="relative flex-1">
        <section className="relative">
          <div aria-hidden className="absolute inset-x-0 top-0 h-[880px] -z-0"
            style={{ maskImage: "radial-gradient(ellipse 75% 70% at 50% 30%, black 20%, transparent 80%)", WebkitMaskImage: "radial-gradient(ellipse 75% 70% at 50% 30%, black 20%, transparent 80%)" }}>
            <GlyphField />
          </div>
          <div aria-hidden className="absolute left-1/2 -translate-x-1/2 top-[260px] w-[1100px] h-[700px] rounded-full pointer-events-none"
            style={{ background: "radial-gradient(closest-side, rgba(255,255,255,0.08), transparent)" }} />
          <div aria-hidden className="absolute inset-x-0 top-0 h-[900px] sm:h-[760px] pointer-events-none [background:radial-gradient(ellipse_95%_42%_at_50%_36%,rgba(20,20,20,0.94),rgba(20,20,20,0.6)_60%,transparent_85%)] sm:[background:radial-gradient(ellipse_42%_40%_at_50%_34%,rgba(20,20,20,0.92),rgba(20,20,20,0.6)_60%,transparent_85%)]" />
          <div className="relative max-w-7xl mx-auto px-5 sm:px-8 pt-20 sm:pt-28 pb-24 text-center">
            <h1 className="rise text-[46px] sm:text-[80px] leading-[1] font-semibold tracking-[-0.045em] max-w-4xl mx-auto text-balance">
              Write code together,<br /><span className="text-editor-muted">in one tab.</span>
            </h1>
            <p className="rise mt-7 text-[19px] sm:text-[22px] text-[#bdbdbd] max-w-2xl mx-auto leading-relaxed text-pretty" style={{ animationDelay: "80ms" }}>
              Edit the same files live, run the project in a terminal the whole team shares,
              propose changes as a reviewed diff, and ship it to GitHub.
            </p>
            <div className="rise mt-10 flex flex-wrap items-center justify-center gap-3" style={{ animationDelay: "160ms" }}>
              <Link href="/register" className="btn-primary !h-14 !px-7 !text-[18px] !rounded-xl group">
                Create free account <ArrowRight size={19} className="transition-transform duration-200 ease-out group-hover:translate-x-0.5" />
              </Link>
              <Link href="/login" className="btn-secondary !h-14 !px-7 !text-[18px] !rounded-xl">Sign in</Link>
            </div>
            <ul className="rise mt-10 flex flex-wrap justify-center gap-2.5" style={{ animationDelay: "200ms" }} aria-label="Languages you can run">
              {LANGS.map((l) => <li key={l} className="h-10 px-4 inline-flex items-center rounded-full border border-editor-border-strong bg-editor-panel/80 backdrop-blur text-[16px] font-medium text-[#d6d6d6]">{l}</li>)}
            </ul>
            <div className="rise mt-16 sm:mt-20 max-w-6xl mx-auto" style={{ animationDelay: "260ms" }}>
              <ProductShot />
            </div>
          </div>
        </section>

        <section className="max-w-7xl mx-auto px-5 sm:px-8 py-28" aria-labelledby="features">
          <div className="max-w-3xl mb-14">
            <h2 id="features" className="text-[36px] sm:text-[48px] font-semibold tracking-[-0.035em] leading-[1.05] text-balance">
              From the first line to a merged change
            </h2>
            <p className="mt-5 text-[20px] text-editor-muted leading-relaxed max-w-2xl">
              The editor, the terminal, the review and the conversation live in one project, so nobody pastes code into a chat again.
            </p>
          </div>
          <Features />
        </section>

        <section className="max-w-7xl mx-auto px-5 sm:px-8 pb-28" aria-labelledby="steps">
          <h2 id="steps" className="text-[36px] sm:text-[48px] font-semibold tracking-[-0.035em] leading-[1.05] mb-14">Three steps to a shipped change</h2>
          <ol className="grid md:grid-cols-3 gap-4">
            {STEPS.map(([t, d, hint], i) => (
              <li key={t} className="relative card p-7 overflow-hidden">
                <span aria-hidden className="absolute -right-2 -top-6 font-mono text-[120px] font-bold leading-none text-white/[0.04] select-none">{i + 1}</span>
                <span className="inline-flex w-12 h-12 items-center justify-center rounded-xl bg-white text-[#111] font-mono text-[18px] font-bold">{i + 1}</span>
                <h3 className="mt-6 text-[25px] font-semibold tracking-tight">{t}</h3>
                <p className="mt-2.5 text-[17px] text-editor-muted leading-relaxed">{d}</p>
                <p className="mt-6 pt-4 border-t border-editor-border font-mono text-[15px] text-editor-faint">{hint}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="max-w-7xl mx-auto px-5 sm:px-8 pb-28" aria-labelledby="roles">
          <div className="card shadow-card p-7 sm:p-12 grid lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] gap-10 lg:gap-16 items-center">
            <div>
              <h2 id="roles" className="text-[32px] sm:text-[40px] font-semibold tracking-[-0.03em] leading-[1.1]">Access for every role</h2>
              <p className="mt-4 text-[18px] text-editor-muted leading-relaxed max-w-sm">
                Invite teammates by username. Each role adds to the one before it, and the server checks it on every request.
              </p>
            </div>
            <div className="overflow-x-auto -mx-2 px-2">
              <table className="w-full min-w-[560px] text-[17px]">
                <thead>
                  <tr>
                    <th className="sr-only">Right</th>
                    {ROLES.map((r) => <th key={r} scope="col" className="pb-4 px-2 font-semibold text-center w-[16%]">{r}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {RIGHTS.map(([right, from]) => (
                    <tr key={right} className="border-t border-editor-border">
                      <th scope="row" className="py-4 pr-4 font-normal text-left text-editor-muted">{right}</th>
                      {ROLES.map((r, i) => (
                        <td key={r} className="py-4 px-2 text-center">
                          {i >= from
                            ? <Check size={17} strokeWidth={2.4} className="inline text-editor-text" aria-label="yes" />
                            : <span className="inline-block w-3 h-px bg-editor-border-strong align-middle" aria-label="no" />}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section className="relative border-t border-editor-border overflow-hidden">
          <div aria-hidden className="absolute inset-0"
            style={{ maskImage: "radial-gradient(ellipse 60% 80% at 50% 50%, black, transparent 85%)", WebkitMaskImage: "radial-gradient(ellipse 60% 80% at 50% 50%, black, transparent 85%)" }}>
            <GlyphField intensity={0.8} />
          </div>
          <div className="relative max-w-7xl mx-auto px-5 sm:px-8 py-32 flex flex-col items-center text-center">
            <Mark size={64} blink />
            <h2 className="mt-8 text-[40px] sm:text-[56px] font-semibold tracking-[-0.04em] leading-[1.05]">Start a project in a minute</h2>
            <p className="mt-4 text-[20px] text-editor-muted">Pick a template or drop in your code, then invite the team.</p>
            <Link href="/register" className="btn-primary !h-14 !px-7 !text-[18px] !rounded-xl mt-10 group">
              Create free account <ArrowRight size={19} className="transition-transform duration-200 ease-out group-hover:translate-x-0.5" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="relative border-t border-editor-border">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-9 flex flex-wrap items-center justify-between gap-4 text-[16px] text-editor-muted">
          <span>Open-source collaborative editor · {new Date().getFullYear()}</span>
          <nav className="flex items-center gap-6">
            <Link href="/login" className="hover:text-editor-text transition-colors">Sign in</Link>
            <Link href="/register" className="hover:text-editor-text transition-colors">Create account</Link>
            <a href="https://github.com/wxrmz/Codecollab" className="flex items-center gap-1.5 hover:text-editor-text transition-colors"><Github size={15} /> Source</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}

type Scope = "all" | "personal" | number;

function ScopeTabs({ scope, setScope, orgs, counts }: {
  scope: Scope; setScope: (s: Scope) => void; orgs: Org[]; counts: Map<Scope, number>;
}) {
  const tabs: [Scope, string][] = [["all", "All"], ["personal", "Personal"], ...orgs.map((o) => [o.id, o.name] as [Scope, string])];
  return (
    <div role="tablist" aria-label="Filter projects" className="flex flex-wrap gap-2">
      {tabs.map(([id, label]) => (
        <button key={String(id)} role="tab" aria-selected={scope === id} onClick={() => setScope(id)}
          className={`relative h-11 px-4 rounded-full text-[15.5px] font-medium transition-[color,border-color,transform] duration-150 active:scale-[0.97]
            ${scope === id ? "text-[#111]" : "text-editor-muted hover:text-editor-text border border-editor-border hover:border-editor-border-strong"}`}>
          {scope === id && (
            <motion.span layoutId="scope-pill" transition={layoutSpring} className="absolute inset-0 rounded-full bg-[#f5f5f5]" />
          )}
          <span className="relative inline-flex items-center gap-2">
            {typeof id === "number" && <OrgAvatar org={orgs.find((o) => o.id === id)!} size={20} />}
            <span className="max-w-[14rem] truncate">{label}</span>
            <span className={`tabular-nums ${scope === id ? "text-[#555]" : "text-editor-faint"}`}>{counts.get(id) ?? 0}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

function OrgStrip({ orgs, onNew }: { orgs: Org[]; onNew: () => void }) {
  return (
    <section className="mb-12" aria-labelledby="orgs-h">
      <h2 id="orgs-h" className="text-[20px] font-semibold tracking-tight mb-4">
        Organizations {orgs.length > 0 && <span className="text-editor-faint font-normal tabular-nums">{orgs.length}</span>}
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {orgs.map((o) => (
          <motion.div key={o.id} variants={itemVariants} initial="hidden" animate="show">
            <Link href={`/orgs/${o.id}`} className="lift card h-full p-5 flex items-center gap-4 hover:border-editor-border-strong hover:bg-[#1f1f1f] group">
              <OrgAvatar org={o} size={48} />
              <span className="flex-1 min-w-0">
                <span className="block text-[17px] font-semibold truncate">{o.name}</span>
                <span className="block text-[14.5px] text-editor-muted">
                  {o.member_count} member{o.member_count === 1 ? "" : "s"} · {o.project_count} project{o.project_count === 1 ? "" : "s"} · <span className="capitalize">{o.role}</span>
                </span>
              </span>
              <ArrowRight size={18} className="text-editor-faint transition-transform group-hover:translate-x-0.5 group-hover:text-editor-text" />
            </Link>
          </motion.div>
        ))}
        <button onClick={onNew}
          className="card border-dashed p-5 flex items-center gap-4 text-left text-editor-muted hover:text-editor-text hover:border-editor-border-strong transition-colors active:scale-[0.98]">
          <span className="grid place-items-center w-12 h-12 rounded-xl border border-dashed border-editor-border-strong shrink-0"><Plus size={20} /></span>
          <span>
            <span className="block text-[17px] font-semibold text-editor-text">New organization</span>
            <span className="block text-[14.5px]">Chat, roles, shared projects</span>
          </span>
        </button>
      </div>
    </section>
  );
}

function Dashboard() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [scope, setScope] = useState<Scope>("all");
  const [modal, setModal] = useState<"project" | "org" | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const actions = useProjectActions(projects, setProjects);

  const fetchAll = async () => {
    setError("");
    try {
      const [p, o] = await Promise.all([api.get<Project[]>("/api/projects/"), api.get<Org[]>("/api/orgs/")]);
      setProjects(p.data);
      setOrgs(o.data);
    } catch (err) {
      setError(errMsg(err, "Could not load projects."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchAll(); }, []);

  const handleCreated = (p: Project) => {
    setProjects((prev) => [p, ...prev]);
    setModal(null);
    toast.success(`${p.name} created`);
  };

  const handleLogout = async () => {
    await logout();
    router.push("/");
  };

  const counts = new Map<Scope, number>([["all", projects.length], ["personal", projects.filter((p) => !p.org).length]]);
  for (const o of orgs) counts.set(o.id, projects.filter((p) => p.org?.id === o.id).length);
  const visible = projects.filter((p) => scope === "all" || (scope === "personal" ? !p.org : p.org?.id === scope));
  const scopeOrg = typeof scope === "number" ? orgs.find((o) => o.id === scope) : undefined;

  const own = projects.filter((p) => p.role === "owner").length;
  const approved = projects.reduce((n, p) => n + p.review_summary.filter((r) => r.status === "approved").length, 0);

  return (
    <div className="roomy min-h-screen">
      <TopBar>
        <NotificationBell />
        <Link href="/profile" className="btn-ghost !pl-1.5" title="Profile">
          {user && <Avatar user={user} size={28} />}<span className="hidden sm:inline">{user?.username}</span>
        </Link>
        <button onClick={handleLogout} className="icon-btn" title="Sign out" aria-label="Sign out"><LogOut size={18} /></button>
      </TopBar>

      <header className="relative border-b border-editor-border overflow-hidden">
        <div aria-hidden className="absolute inset-0"
          style={{ maskImage: "linear-gradient(90deg, transparent, black 45%, black)", WebkitMaskImage: "linear-gradient(90deg, transparent, black 45%, black)" }}>
          <GlyphField intensity={0.7} cell={15} />
        </div>
        <div className="relative max-w-7xl mx-auto px-5 sm:px-8 py-14 flex flex-wrap items-end justify-between gap-8">
          <div>
            <p className="text-[18px] text-editor-muted">Welcome back, <span className="text-editor-text">{user?.username}</span></p>
            <h1 className="mt-2 text-[40px] sm:text-[52px] font-semibold tracking-[-0.04em] leading-none">Projects</h1>
            <AnimatePresence>
              {!loading && projects.length + orgs.length > 0 && (
                <motion.dl initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={smooth}
                  className="mt-8 flex flex-wrap gap-x-10 gap-y-4">
                  {([["Yours", own], ["Shared with you", projects.length - own], ["Organizations", orgs.length], ["Approvals", approved]] as [string, number][]).map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-[15px] text-editor-muted">{k}</dt>
                      <dd className="mt-1.5 text-[32px] font-semibold tabular-nums leading-none">{v}</dd>
                    </div>
                  ))}
                </motion.dl>
              )}
            </AnimatePresence>
          </div>
          <div className="flex flex-wrap gap-3">
            <button onClick={() => setModal("org")} className="btn-secondary"><Building2 size={18} /> New organization</button>
            <button onClick={() => setModal("project")} className="btn-primary"><Plus size={18} /> New project</button>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-5 sm:px-8 pt-10 pb-24">
        <AnimatePresence>
          {error && (
            <motion.div role="alert" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={smooth}
              className="mb-8 rounded-xl border border-editor-red/30 bg-editor-red/[0.08] px-5 py-4 text-[15px] flex flex-wrap items-center justify-between gap-4">
              <span className="text-editor-red">{error}</span>
              <button onClick={() => { setLoading(true); fetchAll(); }} className="btn-secondary"><RotateCw size={15} /> Retry</button>
            </motion.div>
          )}
        </AnimatePresence>

        {loading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => <div key={i} className="skeleton h-[260px] !rounded-xl" />)}
          </div>
        ) : projects.length === 0 && orgs.length === 0 && !error ? (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={smooth}
            className="card border-dashed px-6 py-20 flex flex-col items-center text-center">
            <Mark size={56} blink />
            <p className="mt-6 text-[22px] font-semibold tracking-tight">No projects yet</p>
            <p className="mt-2 text-[17px] text-editor-muted max-w-md leading-relaxed">
              Create your first project, or ask a teammate to add you by your username, <span className="text-editor-text font-medium">{user?.username}</span>.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <button onClick={() => setModal("org")} className="btn-secondary"><Building2 size={18} /> New organization</button>
              <button onClick={() => setModal("project")} className="btn-primary"><Plus size={18} /> New project</button>
            </div>
          </motion.div>
        ) : (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={smooth}>
            <OrgStrip orgs={orgs} onNew={() => setModal("org")} />
            <div className="mb-10 flex flex-wrap items-center justify-between gap-4">
              <ScopeTabs scope={scope} setScope={setScope} orgs={orgs} counts={counts} />
              <AnimatePresence mode="wait">
                {scopeOrg && (
                  <motion.div key={scopeOrg.id} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={quick}>
                    <Link href={`/orgs/${scopeOrg.id}`} className="btn-ghost">Open {scopeOrg.name} <ArrowRight size={17} /></Link>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <div key={String(scope)} className="fade-swap">
                {visible.length === 0 ? (
                  <div className="card border-dashed px-6 py-16 text-center">
                    <p className="text-[19px] font-semibold tracking-tight">Nothing here yet</p>
                    <p className="mt-2 text-[16px] text-editor-muted">
                      {scopeOrg ? <>Create a project in {scopeOrg.name}, or move one here from its menu.</> : <>Projects you keep to yourself show up here.</>}
                    </p>
                    <button onClick={() => setModal("project")} className="btn-primary mt-6"><Plus size={18} /> New project</button>
                  </div>
                ) : (
                  <ProjectBoard projects={visible} actions={{ ...actions, orgs }} onReorder={actions.onReorder}
                    title={scope === "all" ? "Projects" : scope === "personal" ? "Personal" : scopeOrg?.name} />
                )}
            </div>
          </motion.div>
        )}
      </div>

      <AnimatePresence>
        {modal === "project" && (
          <CreateProjectModal key="p" orgs={orgs} defaultOrgId={typeof scope === "number" ? scope : null}
            onCreated={handleCreated} onClose={() => setModal(null)} />
        )}
        {modal === "org" && (
          <CreateOrgModal key="o" onClose={() => setModal(null)}
            onCreated={(o) => { setModal(null); toast.success(`${o.name} created`); router.push(`/orgs/${o.id}`); }} />
        )}
      </AnimatePresence>
    </div>
  );
}

export default function HomePage() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-[13px] text-editor-muted">
        <span className="appear-late"><Spinner label="Loading" /></span>
      </div>
    );
  }

  return user ? <Dashboard /> : <LandingPage />;
}
