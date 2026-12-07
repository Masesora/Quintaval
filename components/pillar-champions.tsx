"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { PillarChampion } from "@/lib/domain";
import { getBackend } from "@/lib/client/backend";
import { flag } from "@/lib/data/catalog";
import { fmtScore } from "@/lib/utils";
import { useI18n } from "@/components/i18n-provider";

/**
 * Mejor posicionadas: un solo cartel turquesa con el «quinteto ideal», el mismo
 * lenguaje que la ficha de empresa. Cinco barras, una por pilar, a la altura de
 * la nota de la empresa que lo lidera; encima, su nombre y su nota. Cada barra
 * lleva a la ficha de esa empresa. Solo revela el pilar que lidera cada una.
 * La nota más alta va en azul marino (el rosa se reserva a notas bajas y a Valorar).
 * Si la empresa ha reclamado su ficha y subido su logo, se muestra el logo en vez del nombre.
 */
export function PillarChampions({ country, refresh, initial }: { country: string; refresh: number; initial?: PillarChampion[] }) {
  const { t, locale } = useI18n();
  const [items, setItems] = useState<PillarChampion[] | null>(initial ?? null);

  useEffect(() => {
    let alive = true;
    void getBackend().champions(country).then((c) => { if (alive) setItems(c); }).catch(() => { if (alive) setItems([]); });
    return () => { alive = false; };
  }, [country, refresh]);

  if (items && items.length === 0) return null;
  const top = items?.length ? Math.max(...items.map((c) => c.value)) : null;

  return (
    <section aria-labelledby="champions-title" className="space-y-5">
      <h2 id="champions-title" className="qv-up text-center font-serif text-[3.1rem] font-medium leading-[0.95] tracking-[-0.04em] text-ink sm:text-[4.4rem]">
        {t.ranking.championsTitle}{" "}
        <em className="font-normal text-brand">{t.ranking.championsEm}</em>
      </h2>

      <div className="relative overflow-hidden rounded-[1.75rem] bg-brand-vivid px-3 pb-0 pt-4 text-ink sm:px-6 sm:pt-5">
        {/* líneas de referencia 1–5, como un gráfico de cotización */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 top-[38%]" aria-hidden>
          {[0, 25, 50, 75].map((p) => <span key={p} className="absolute inset-x-0 border-t border-dashed border-ink/15" style={{ top: `${p}%` }} />)}
        </div>

        <ol className="relative grid grid-cols-5 items-end gap-1.5 sm:gap-3">
          {(items ?? Array.from({ length: 5 }, () => null)).map((c, i) => (
            <li key={c?.pillar ?? i} className="flex h-[16.5rem] min-w-0 flex-col justify-end sm:h-[19rem]">
              {c ? (
                <Link href={`/${locale}/empresa/${c.company.slug}`} className="group flex h-full flex-col justify-end"
                  aria-label={`${t.pillars[c.pillar].label}: ${c.company.name}, ${fmtScore(c.value, locale)}`}>
                  <span className="qv-up mb-2 block px-0.5 text-center" style={{ animationDelay: `${0.5 + i * 0.1}s` }}>
                    {c.company.logo ? (
                      // Logo subido por la propia empresa al reclamar su ficha (perfil de empresa)
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.company.logo} alt={c.company.name} loading="lazy"
                        className="mx-auto h-8 w-full max-w-[5.5rem] object-contain sm:h-10" />
                    ) : (
                      <span className="line-clamp-2 break-words text-xs font-bold leading-tight sm:text-sm">{c.company.name}</span>
                    )}
                    <span className="text-[11px] sm:text-xs">{flag(c.company.country)}</span>
                    <span className="block font-serif text-[1.7rem] font-light leading-none tabular-nums sm:text-[2.6rem]">{fmtScore(c.value, locale)}</span>
                  </span>
                  <span className={`qv-grow relative block rounded-t-xl transition-[filter,transform] duration-300 group-hover:-translate-y-1 group-hover:brightness-105 ${c.value === top ? "bg-ink" : "bg-background"}`}
                    style={{ height: `${(c.value / 5) * 62}%`, animationDelay: `${0.2 + i * 0.1}s` }}>
                    <span className="absolute inset-x-0 bottom-3 flex justify-center">
                      <span className={`rotate-180 text-[10px] font-bold tracking-[0.16em] [writing-mode:vertical-rl] sm:text-xs ${c.value === top ? "text-background" : "text-ink"}`}>
                        {t.pillars[c.pillar].label.toUpperCase()}
                      </span>
                    </span>
                  </span>
                </Link>
              ) : (
                <span className="block h-1/2 animate-pulse rounded-t-xl bg-background/50" />
              )}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
