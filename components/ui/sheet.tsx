"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/** Modal accesible: bottom-sheet a pantalla completa en móvil, diálogo centrado en desktop. */
export function Sheet({
  open, onClose, title, closeLabel, children, className,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  closeLabel: string;
  children: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      aria-label={title}
      className={cn(
        "m-0 mt-auto max-h-[100dvh] w-full max-w-none rounded-t-2xl border bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/40 backdrop:backdrop-blur-sm",
        "sm:m-auto sm:max-w-lg sm:rounded-2xl",
        className,
      )}
    >
      {open && (
        <div className="flex max-h-[100dvh] flex-col sm:max-h-[85vh]">
          <header className="flex items-center justify-between border-b px-5 py-3.5">
            <h2 className="text-sm font-semibold text-ink">{title}</h2>
            <button onClick={onClose} aria-label={closeLabel} className="-mr-2 rounded-md p-2 hover:bg-surface">
              <X className="h-4 w-4" />
            </button>
          </header>
          <div className="overflow-y-auto overscroll-contain px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5">
            {children}
          </div>
        </div>
      )}
    </dialog>
  );
}
