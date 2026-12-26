"use client";

import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { PILLARS, type PillarKey } from "@/lib/domain";
import { HIGHLIGHTS } from "@/lib/highlights";
import { cn } from "@/lib/utils";
import { useI18n } from "@/components/i18n-provider";

/** Al votar: «Lo que destacas», insignias en positivo por pilar. Opcional, sin límite.
 *  Cada pilar va plegado para no alargar el voto: se abre con un toque. */
export function HighlightPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const { t, f } = useI18n();
  const [openKey, setOpenKey] = useState<PillarKey | null>(null);
  const toggle = (code: string) => onChange(value.includes(code) ? value.filter((c) => c !== code) : [...value, code]);
  return (
    <section className="mt-5" aria-labelledby="hl-title">
      <h4 id="hl-title" className="text-sm font-semibold text-ink">{t.flow.rate.highlightsTitle}</h4>
      <p className="text-xs text-muted-foreground">{t.flow.rate.highlightsHint}</p>
      <div className="mt-2 divide-y divide-track rounded-md border border-track">
        {PILLARS.map((p) => {
          const codes = HIGHLIGHTS[p.key];
          const marked = codes.filter((c) => value.includes(c)).length;
          const isOpen = openKey === p.key;
          return (
            <div key={p.key}>
              <button type="button" aria-expanded={isOpen} onClick={() => setOpenKey(isOpen ? null : p.key)}
                className="flex min-h-11 w-full items-center justify-between gap-3 px-3 text-left">
                <span className="text-sm font-semibold text-ink">{t.pillars[p.key].label}</span>
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                  {marked > 0 && <span className="rounded-full bg-brand-vivid px-2 py-0.5 font-semibold text-ink">{f(t.flow.rate.highlightsMarked, { n: marked })}</span>}
                  <ChevronDown className={cn("h-4 w-4 transition-transform", isOpen && "rotate-180")} aria-hidden />
                </span>
              </button>
              {isOpen && (
                <div className="flex flex-wrap gap-1.5 px-3 pb-3">
                  {codes.map((code) => {
                    const on = value.includes(code);
                    return (
                      <button key={code} type="button" aria-pressed={on} onClick={() => toggle(code)}
                        className={cn("inline-flex min-h-9 items-center gap-1 rounded-full border px-3 py-1.5 text-left text-xs leading-tight transition-colors",
                          on ? "border-brand bg-brand-vivid font-semibold text-ink" : "border-ink/15 bg-background text-ink-soft hover:border-ink/40")}>
                        {on && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />}
                        {t.highlights[code]}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** En la ficha: porcentaje de votos que marca cada insignia, por pilar, de más a menos. */
export function HighlightStats({ value }: { value: Record<string, number> }) {
  const { t, locale } = useI18n();
  const pct = (n: number) => `${n.toLocaleString(locale)} %`;
  return (
    <div className="space-y-3">
      {PILLARS.map((p) => {
        const rows = [...HIGHLIGHTS[p.key]].sort((a, b) => (value[b] ?? 0) - (value[a] ?? 0));
        return (
          <div key={p.key}>
            <p className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-background/60">{t.pillars[p.key].label}</p>
            <ul className="space-y-1">
              {rows.map((code) => {
                const v = value[code] ?? 0;
                return (
                  <li key={code} className="grid grid-cols-[1fr_auto] items-center gap-x-3 text-xs">
                    <span className="text-background/85">{t.highlights[code]}</span>
                    <span className="tabular-nums text-background">{pct(v)}</span>
                    <span className="col-span-2 h-1 overflow-hidden rounded-full bg-background/15" aria-hidden>
                      <span className="block h-full rounded-full bg-brand-vivid" style={{ width: `${v}%` }} />
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
