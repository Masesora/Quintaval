"use client";

import { useEffect, useId, useState } from "react";
import { Search, X } from "lucide-react";
import type { PublicCompany } from "@/lib/domain";
import { getBackend } from "@/lib/client/backend";
import { flag } from "@/lib/data/catalog";
import { useDebounced } from "@/hooks/use-debounced";
import { useI18n } from "@/components/i18n-provider";

/** Selector con búsqueda (combobox accesible). */
export function CompanyPicker({
  label, value, onChange, accent,
}: {
  label: string;
  value: PublicCompany | null;
  onChange: (c: PublicCompany | null) => void;
  accent: "brand" | "accent";
}) {
  const { t } = useI18n();
  const id = useId();
  const [q, setQ] = useState("");
  const dq = useDebounced(q, 180);
  const [results, setResults] = useState<PublicCompany[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!dq.trim()) { setResults([]); return; }
    const ac = new AbortController();
    getBackend().listCompanies({ q: dq, country: "", sector: "", order: "best", limit: 8 }, ac.signal)
      .then((r) => setResults(r.items)).catch(() => {});
    return () => ac.abort();
  }, [dq]);

  const swatch = accent === "brand" ? "border-brand bg-brand" : "border-accent bg-accent";

  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2.5">
        <span className="flex min-w-0 items-center gap-2">
          <span className={`h-3 w-3 shrink-0 rounded-sm border-2 ${swatch} ${accent === "accent" ? "border-dashed bg-transparent" : ""}`} aria-hidden />
          <span className="truncate font-medium text-ink">{value.name}</span>
          <span aria-hidden>{flag(value.country)}</span>
        </span>
        <button onClick={() => onChange(null)} className="rounded p-1 text-muted-foreground hover:bg-surface" aria-label={`${t.versus.change}: ${label}`}>
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-muted-foreground">{label}</label>
      <Search className="pointer-events-none absolute left-3 top-[2.05rem] h-4 w-4 text-muted-foreground" aria-hidden />
      <input id={id} role="combobox" aria-expanded={open && results.length > 0} aria-controls={`${id}-list`}
        value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
        placeholder={t.versus.search} autoComplete="off" maxLength={80}
        className="h-10 w-full rounded-md border bg-background pl-9 pr-3 text-sm text-ink placeholder:text-muted-foreground" />
      {open && dq.trim() && (
        <ul id={`${id}-list`} role="listbox" className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-md border bg-background shadow-card">
          {results.length === 0 ? (
            <li className="px-3 py-2 text-sm text-muted-foreground">{t.versus.noResults}</li>
          ) : results.map((r) => (
            <li key={r.id} role="option" aria-selected={false}>
              <button className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-surface"
                onClick={() => { onChange(r); setQ(""); setOpen(false); }}>
                <span className="truncate text-ink">{r.name}</span><span aria-hidden>{flag(r.country)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
