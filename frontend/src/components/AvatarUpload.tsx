"use client";

import { useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { toast } from "sonner";
import api, { errMsg } from "@/lib/api";
import { cropToSquare } from "@/lib/avatar";

export default function AvatarUpload<T>({ endpoint, hasImage, onChange, children, label = "Change picture", rounded = "rounded-full" }: {
  endpoint: string;
  hasImage: boolean;
  onChange: (data: T) => void;
  children: React.ReactNode;
  label?: string;
  rounded?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|gif|avif|heic)$/.test(file.type)) { toast.error("Choose a PNG, JPEG or WebP image"); return; }
    setBusy(true);
    try {
      const blob = await cropToSquare(file);
      const form = new FormData();
      form.append("file", blob, "avatar");
      onChange((await api.put<T>(endpoint, form)).data);
      toast.success("Picture updated");
    } catch (err) { toast.error(errMsg(err, "Could not upload the picture.")); } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  const remove = async () => {
    setBusy(true);
    try { onChange((await api.delete<T>(endpoint)).data); toast.success("Picture removed"); }
    catch (err) { toast.error(errMsg(err, "Could not remove the picture.")); } finally { setBusy(false); }
  };

  return (
    <div className="relative group/avatar inline-flex shrink-0">
      {children}
      <button type="button" onClick={() => input.current?.click()} disabled={busy} aria-label={label}
        className={`absolute inset-0 ${rounded} flex items-center justify-center bg-black/55 text-white opacity-0 group-hover/avatar:opacity-100 focus-visible:opacity-100 transition-opacity duration-200 ${busy ? "!opacity-100" : ""}`}>
        {busy ? <span className="spinner" /> : <Camera size={22} />}
      </button>
      {hasImage && !busy && (
        <button type="button" onClick={remove} aria-label="Remove picture"
          className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-editor-panel border border-editor-border-strong text-editor-muted hover:text-editor-red flex items-center justify-center opacity-0 group-hover/avatar:opacity-100 focus-visible:opacity-100 transition-[opacity,color] duration-200">
          <Trash2 size={14} />
        </button>
      )}
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
}
