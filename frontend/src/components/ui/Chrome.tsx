import Link from "next/link";
import { ReactNode } from "react";
import { userAvatarUrl } from "@/lib/avatar";
import { UserRef } from "@/types";
import FadeImg from "./FadeImg";

export function Mark({ size = 28, blink = false }: { size?: number; blink?: boolean }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 32 32" className="shrink-0" style={{ filter: "drop-shadow(0 4px 10px rgba(255,255,255,0.12))" }}>
      <defs>
        <linearGradient id="cc-mark-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#bdbdbd" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="8" fill="url(#cc-mark-bg)" />
      <rect x="1.5" y="1.5" width="29" height="29" rx="7.5" fill="none" stroke="#fff" strokeOpacity="0.7" />
      <line x1="1" y1="9" x2="31" y2="9" stroke="#141414" strokeOpacity="0.14" />
      <circle cx="5.5" cy="5" r="1.1" fill="#141414" fillOpacity="0.35" />
      <circle cx="9" cy="5" r="1.1" fill="#141414" fillOpacity="0.35" />
      <path d="M8 14.5 12.5 18.5 8 22.5" fill="none" stroke="#141414" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="15" y="21" width="8.5" height="2.4" rx="1.2" fill="#141414" className={blink ? "mark-cursor" : undefined} />
    </svg>
  );
}

export function Brand({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="group inline-flex items-center gap-2.5 rounded-lg" aria-label="CodeCollab home">
      <Mark size={30} />
      <span className="font-semibold text-[17px] tracking-tight text-editor-text">CodeCollab</span>
    </Link>
  );
}

export function TopBar({ children, width = "max-w-7xl" }: { children?: ReactNode; width?: string }) {
  return (
    <header className="roomy sticky top-0 z-30 glass border-b border-editor-border">
      <div className={`${width} mx-auto px-5 sm:px-6 h-16 flex items-center justify-between gap-4`}>
        <Brand />
        <nav className="flex items-center gap-1.5">{children}</nav>
      </div>
    </header>
  );
}

export function Spinner({ label }: { label?: string }) {
  return <span className="inline-flex items-center gap-2"><span className="spinner" aria-hidden />{label}</span>;
}

export function Avatar({ user, size = 28 }: { user: UserRef; size?: number }) {
  const src = userAvatarUrl(user);
  if (src) {
    return <FadeImg src={src} alt="" aria-hidden width={size} height={size} draggable={false}
      className="rounded-full object-cover shrink-0 border border-editor-border-strong bg-editor-surface" style={{ width: size, height: size }} />;
  }
  return (
    <span aria-hidden className="inline-flex items-center justify-center rounded-full bg-editor-surface border border-editor-border-strong font-semibold text-editor-text shrink-0"
      style={{ width: size, height: size, fontSize: size * 0.42 }}>
      {user.username[0]?.toUpperCase()}
    </span>
  );
}
