"use client";

import { useEffect, useId, useState } from "react";
import { Link2, Search, X } from "lucide-react";
import type { PublicCompany } from "@/lib/domain";
import { getBackend } from "@/lib/client/backend";
import { flag } from "@/lib/data/catalog";
import { useDebounced } from "@/hooks/use-debounced";
import { useI18n } from "@/components/i18n-provider";
import { track } from "@/lib/client/funnel";

/** Selector con búsqueda (combobox accesible). */
export function CompanyPicker({
  label, value, onChange, accent, onAddByLink, inline,
}: {
  label: string;
  value: PublicCompany | null;
  onChange: (c: PublicCompany | null) => void;
  accent: "brand" | "accent";
  /** Si no hay coincidencias, ofrece añadir la empresa con un enlace (web, Maps o LinkedIn). */
  onAddByLink?: (name: string) => void;
  /** Dentro de un diálogo: la lista ocupa su sitio en vez de flotar (si flota, el diálogo la recorta). */
  inline?: boolean;
}) {
  const { f } = useI18n();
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
      .then((r) => { setResults(r.items); if (!r.items.length && dq.trim().length >= 3) track("search_empty"); }).catch(() => {});
    return () => ac.abort();
  }, [dq]);

  const swatch = accent === "brand" ? "bg-brand-vivid" : "bg-accent";

  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-full border border-ink/20 bg-background px-4 py-2.5">
        <span className="flex min-w-0 items-center gap-2">
          <span className={`h-3 w-3 shrink-0 rounded-full ${swatch}`} aria-hidden />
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
      <Search className="pointer-events-none absolute left-3 top-[2.2rem] h-4 w-4 text-muted-foreground" aria-hidden />
      <input id={id} role="combobox" aria-expanded={open && results.length > 0} aria-controls={`${id}-list`}
        value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          const first = results[0];
          if (first) { onChange(first); setQ(""); setOpen(false); }
          else if (onAddByLink && q.trim()) onAddByLink(q.trim());
        }}
        placeholder={t.versus.search} autoComplete="off" maxLength={80}
        className="h-11 w-full rounded-full border border-ink/20 bg-background pl-9 pr-3 text-sm text-ink placeholder:text-muted-foreground" />
      {open && dq.trim() && (
        <ul id={`${id}-list`} role="listbox" className={inline ? "mt-2 w-full overflow-hidden rounded-xl border border-ink/15 bg-background" : "absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-ink/15 bg-background shadow-lg"}>
          {results.length === 0 && !onAddByLink && (
            <li className="px-3 py-2 text-sm text-muted-foreground">{t.versus.noResults}</li>
          )}
          {results.map((r) => (
            <li key={r.id} role="option" aria-selected={false}>
              <button className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-surface"
                onClick={() => { onChange(r); setQ(""); setOpen(false); }}>
                <span className="truncate text-ink">{r.name}</span><span aria-hidden>{flag(r.country)}</span>
              </button>
            </li>
          ))}
          {onAddByLink && (
            <li role="option" aria-selected={false} className={results.length ? "border-t" : undefined}>
              <button className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left hover:bg-surface"
                onClick={() => { onAddByLink(dq.trim()); setQ(""); setOpen(false); }}>
                <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
                <span>
                  <span className="block text-sm font-semibold text-ink">{f(t.flow.addLink.option, { name: dq.trim() })}</span>
                  <span className="block text-xs text-muted-foreground">{t.flow.addLink.optionHint}</span>
                </span>
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
