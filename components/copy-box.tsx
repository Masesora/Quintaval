"use client";

import { useState } from "react";

/** Bloque de código con botón de copiar (etiqueta insertable). */
export function CopyBox({ label, value, copy, copied }: { label: string; value: string; copy: string; copied: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="space-y-2">
      <p className="text-xs font-bold uppercase tracking-[0.14em]">{label}</p>
      <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-xl bg-surface p-3 text-xs">{value}</pre>
      <button type="button"
        onClick={() => { void navigator.clipboard?.writeText(value).then(() => { setDone(true); setTimeout(() => setDone(false), 2000); }); }}
        className="rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-background">
        {done ? copied : copy}
      </button>
    </div>
  );
}
