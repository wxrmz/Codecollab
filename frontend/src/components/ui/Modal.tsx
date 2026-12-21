"use client";

import { ReactNode, useEffect } from "react";
import { motion } from "motion/react";
import { X } from "lucide-react";
import { EASE_OUT, quick } from "@/lib/motion";

export function ModalFrame({ label, onClose, className, children, role = "dialog", z = "z-50" }: {
  label?: string; onClose: () => void; className: string; children: ReactNode; role?: string; z?: string;
}) {
  return (
    <motion.div className={`fixed inset-0 ${z} bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4`}
      initial={{ opacity: 0 }} animate={{ opacity: 1, transition: quick }} exit={{ opacity: 0, transition: { duration: 0.15 } }}
      onMouseDown={onClose}>
      <motion.div role={role} aria-modal="true" aria-label={label} onMouseDown={(e) => e.stopPropagation()}
        initial={{ opacity: 0, scale: 0.97, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0, transition: { duration: 0.24, ease: EASE_OUT } }}
        exit={{ opacity: 0, scale: 0.98, y: 4, transition: { duration: 0.14, ease: EASE_OUT } }}
        className={className}>
        {children}
      </motion.div>
    </motion.div>
  );
}

export default function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <ModalFrame label={title} onClose={onClose}
      className={`w-full ${wide ? "max-w-5xl h-[80vh]" : "max-w-md max-h-[85vh]"} flex flex-col rounded-2xl border border-editor-border-strong bg-editor-panel shadow-pop overflow-hidden`}>
      <div className="shrink-0 flex items-center justify-between pl-5 pr-3 h-12 border-b border-editor-border">
        <h2 className="text-[14px] font-semibold">{title}</h2>
        <button onClick={onClose} className="icon-btn" aria-label="Close"><X size={16} /></button>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">{children}</div>
    </ModalFrame>
  );
}
