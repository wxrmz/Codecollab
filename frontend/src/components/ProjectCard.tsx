"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import {
  Building2, Check, DoorOpen, FolderGit2, GripVertical, MoreHorizontal, Pin, PinOff, Trash2, User as UserIcon,
} from "lucide-react";
import { Org, Project } from "@/types";
import { STATUS } from "@/components/ReviewPanel";
import { Avatar } from "@/components/ui/Chrome";
import { popVariants } from "@/lib/motion";

const fmtDate = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function cover(name: string, cols = 46, rows = 6) {
  let h = 2166136261;
  for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const a = ((h >>> 0) % 97) / 40 + 0.15, b = ((h >>> 8) % 89) / 40 + 0.2, ph = (h >>> 16) % 360;
  const ramp = " .·:-=+*#";
  let out = "";
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const v = (Math.sin(i * a * 0.3 + ph) + Math.sin(j * b + i * 0.12 + ph / 57)) / 2;
      out += ramp[Math.max(0, Math.floor(((v + 1) / 2) ** 1.6 * ramp.length - 0.01))];
    }
    out += "\n";
  }
  return out;
}

export interface CardActions {
  orgs: Org[];
  onPin: (p: Project) => void;
  onMove: (p: Project, orgId: number | null) => void;
  onRemove: (p: Project) => void;
}

function CardMenu({ project, actions, onOpenChange }: { project: Project; actions: CardActions; onOpenChange: (open: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const isOwner = project.role === "owner";
  const set = (v: boolean) => { setOpen(v); onOpenChange(v); };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) set(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") set(false); };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  });

  const item = "w-full flex items-center gap-3 h-11 px-3 rounded-lg text-[15px] text-left hover:bg-editor-surface transition-colors";
  const run = (fn: () => void) => () => { set(false); fn(); };

  return (
    <div ref={box} className="relative" onMouseDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()}>
      <button onClick={() => set(!open)} aria-haspopup="menu" aria-expanded={open} aria-label={`Actions for ${project.name}`}
        className="icon-btn bg-editor-bg/80 backdrop-blur">
        <MoreHorizontal size={18} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div role="menu" variants={popVariants} initial="hidden" animate="show" exit="exit"
            className="absolute right-0 top-[calc(100%+6px)] z-30 w-64 p-1.5 rounded-xl border border-editor-border-strong bg-editor-panel shadow-pop origin-top-right">
            <button role="menuitem" onClick={run(() => actions.onPin(project))} className={item}>
              {project.pinned ? <><PinOff size={17} /> Unpin</> : <><Pin size={17} /> Pin to top</>}
            </button>
            {isOwner && (
              <>
                <p className="px-3 pt-3 pb-1.5 text-[12.5px] text-editor-faint">Move to</p>
                <button role="menuitemradio" aria-checked={!project.org} onClick={run(() => actions.onMove(project, null))} className={item}>
                  <UserIcon size={17} /> <span className="flex-1 truncate">Personal</span>
                  {!project.org && <Check size={16} />}
                </button>
                {actions.orgs.map((o) => (
                  <button key={o.id} role="menuitemradio" aria-checked={project.org?.id === o.id}
                    onClick={run(() => actions.onMove(project, o.id))} className={item}>
                    <Building2 size={17} /> <span className="flex-1 truncate">{o.name}</span>
                    {project.org?.id === o.id && <Check size={16} />}
                  </button>
                ))}
              </>
            )}
            <div className="my-1.5 border-t border-editor-border" />
            <button role="menuitem" onClick={run(() => actions.onRemove(project))} className={`${item} text-editor-red hover:!bg-editor-red/10`}>
              {isOwner ? <><Trash2 size={17} /> Delete project</> : <><DoorOpen size={17} /> Leave project</>}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function ProjectCard({ project, actions, ghost, handle, onMenuOpen }: {
  project: Project;
  actions?: CardActions;
  ghost?: boolean;
  handle?: React.ReactNode;
  onMenuOpen?: (open: boolean) => void;
}) {
  const isOwner = project.role === "owner";
  return (
    <div className={`group relative h-full rounded-xl border bg-editor-panel transition-[border-color,background-color,box-shadow] duration-200
      ${ghost ? "border-editor-border-strong bg-[#1f1f1f] shadow-pop cursor-grabbing" : "lift border-editor-border hover:border-editor-border-strong hover:bg-[#1f1f1f] focus-within:border-editor-border-strong"}`}>
      <div aria-hidden className="relative h-28 rounded-t-xl border-b border-editor-border bg-editor-bg overflow-hidden">
        <pre className={`absolute inset-0 px-4 py-3 font-mono text-[13px] leading-[16px] select-none transition-colors duration-200 ${ghost ? "text-white/[0.4]" : "text-white/[0.22] group-hover:text-white/[0.4]"}`}>{cover(project.name)}</pre>
        <span className="absolute left-4 bottom-3 inline-flex w-11 h-11 items-center justify-center rounded-xl border border-editor-border-strong bg-editor-surface text-editor-text">
          <FolderGit2 size={20} strokeWidth={1.8} />
        </span>
        {project.pinned && (
          <motion.span initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }}
            className="absolute left-[4.25rem] bottom-3 inline-flex h-7 items-center gap-1.5 px-2.5 rounded-full border border-editor-border-strong bg-editor-surface text-[13px] text-editor-text">
            <Pin size={13} /> Pinned
          </motion.span>
        )}
      </div>
      {!ghost && (
        <div className="absolute right-3 top-3 z-10 flex items-center gap-1.5">
          {handle}
          {actions && <CardMenu project={project} actions={actions} onOpenChange={onMenuOpen ?? (() => {})} />}
        </div>
      )}
      <div className="p-5">
        {ghost ? (
          <p className="text-[20px] font-semibold tracking-tight truncate">{project.name}</p>
        ) : (
          <Link href={`/projects/${project.id}`} draggable={false}
            className="block text-[20px] font-semibold tracking-tight truncate after:absolute after:inset-0 after:rounded-xl">
            {project.name}
          </Link>
        )}
        <p className="mt-1.5 text-[15.5px] text-editor-muted truncate">
          {isOwner ? "Owned by you" : <>Shared by <span className="text-editor-text">{project.owner.username}</span></>} · {fmtDate(project.created_at)}
        </p>
        <div className="mt-5 pt-4 border-t border-editor-border flex items-center justify-between gap-3 min-h-[28px]">
          <span className="flex items-center gap-2 min-w-0">
            <span className="chip capitalize">{project.role}</span>
            {project.org && <span className="chip min-w-0 truncate"><Building2 size={13} className="shrink-0" /> <span className="truncate">{project.org.name}</span></span>}
          </span>
          {project.review_summary.length === 0 ? (
            <span className="text-[14.5px] text-editor-faint shrink-0">No reviews</span>
          ) : (
            <span className="flex items-center gap-1.5 shrink-0">
              {project.review_summary.slice(0, 4).map((r) => (
                <span key={r.reviewer.id} className="relative" title={`${r.reviewer.username}: ${STATUS[r.status].label}`}>
                  <Avatar user={r.reviewer} size={26} />
                  <span className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-editor-panel ${STATUS[r.status].dot}`} />
                </span>
              ))}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export function GripHandle(props: React.ButtonHTMLAttributes<HTMLButtonElement> & { ref?: React.Ref<HTMLButtonElement> }) {
  return (
    <button type="button" {...props}
      className="icon-btn bg-editor-bg/80 backdrop-blur cursor-grab active:cursor-grabbing [@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity">
      <GripVertical size={18} />
    </button>
  );
}
