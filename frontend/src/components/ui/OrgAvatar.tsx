import { orgAvatarUrl } from "@/lib/avatar";
import { OrgRef } from "@/types";
import FadeImg from "./FadeImg";

export default function OrgAvatar({ org, size = 40, className = "" }: { org: OrgRef & { avatar_v?: number }; size?: number; className?: string }) {
  const src = orgAvatarUrl(org);
  const radius = Math.round(size * 0.26);
  if (src) {
    return <FadeImg src={src} alt="" aria-hidden width={size} height={size} draggable={false}
      className={`shrink-0 object-cover bg-editor-surface border border-editor-border-strong ${className}`}
      style={{ width: size, height: size, borderRadius: radius }} />;
  }
  return (
    <span aria-hidden className={`shrink-0 inline-flex items-center justify-center font-semibold text-[#141414] ${className}`}
      style={{ width: size, height: size, borderRadius: radius, fontSize: size * 0.42, background: "linear-gradient(140deg, #ffffff 0%, #bdbdbd 100%)" }}>
      {org.name[0]?.toUpperCase()}
    </span>
  );
}
