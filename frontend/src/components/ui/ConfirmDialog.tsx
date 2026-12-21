"use client";

import { AnimatePresence } from "motion/react";
import { ModalFrame } from "./Modal";
import { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from "react";

interface ConfirmOptions { title: string; body?: string; confirmLabel?: string; danger?: boolean }
type Confirm = (o: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<Confirm>(async () => false);
export const useConfirm = () => useContext(ConfirmContext);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  const confirmBtn = useRef<HTMLButtonElement>(null);

  const confirm = useCallback<Confirm>((o) => new Promise((resolve) => setOpen({ ...o, resolve })), []);
  const close = (v: boolean) => { open?.resolve(v); setOpen(null); };

  useEffect(() => {
    if (!open) return;
    confirmBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <AnimatePresence>
        {open && (
          <ModalFrame key="confirm" label={open.title} role="alertdialog" z="z-[60]" onClose={() => close(false)}
            className="w-full max-w-sm rounded-2xl border border-editor-border-strong bg-editor-panel p-5 shadow-pop">
            <h2 id="confirm-title" className="text-[15px] font-semibold mb-1.5">{open.title}</h2>
            {open.body && <p className="text-[13px] text-editor-muted leading-relaxed">{open.body}</p>}
            <div className="flex justify-end gap-2 mt-6">
              <button onClick={() => close(false)} className="btn-secondary">Cancel</button>
              <button ref={confirmBtn} onClick={() => close(true)} className={open.danger ? "btn-danger" : "btn-primary"}>
                {open.confirmLabel ?? "Confirm"}
              </button>
            </div>
          </ModalFrame>
        )}
      </AnimatePresence>
    </ConfirmContext.Provider>
  );
}
