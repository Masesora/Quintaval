"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PILLARS, type PillarChampion } from "@/lib/domain";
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

  if (items && items.length === 0) {
    // Sin empresas en la Bolsa todavía: los cinco pilares siguen a la vista, con su carril vacío.
    return (
      <section aria-labelledby="champions-title" className="space-y-5">
        <h2 id="champions-title" className="text-center font-serif text-[3.1rem] font-medium leading-[0.95] tracking-[-0.04em] text-ink sm:text-[4.4rem]">
          {t.ranking.championsTitle}{" "}
          <em className="font-normal text-brand">{t.ranking.championsEm}</em>
        </h2>
        <div className="rounded-[1.75rem] bg-brand-vivid px-4 py-5 text-ink sm:px-6">
          <ol className="space-y-3">
            {PILLARS.map(({ key }) => (
              <li key={key}>
                <span className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-bold">{t.pillars[key].label}</span>
                  <span className="text-xs text-ink/60">—</span>
                </span>
                <span className="mt-1.5 block h-3 rounded-full bg-ink/10" />
              </li>
            ))}
          </ol>
          <p className="mt-4 text-center text-sm">{t.ranking.championsEmpty}</p>
        </div>
      </section>
    );
  }
  const top = items?.length ? Math.max(...items.map((c) => c.value)) : null;

  return (
    <section aria-labelledby="champions-title" className="space-y-5">
      <h2 id="champions-title" className="qv-up text-center font-serif text-[3.1rem] font-medium leading-[0.95] tracking-[-0.04em] text-ink sm:text-[4.4rem]">
        {t.ranking.championsTitle}{" "}
        <em className="font-normal text-brand">{t.ranking.championsEm}</em>
      </h2>

      <div className="relative overflow-hidden rounded-[1.75rem] bg-brand-vivid px-3 pb-4 pt-4 text-ink sm:px-6 sm:pb-5 sm:pt-5">
        {/* Móvil: una fila por pilar con su nombre completo, la barra y la líder. */}
        <ol className="space-y-3 sm:hidden">
          {(items ?? Array.from({ length: 5 }, () => null)).map((c, i) => (
            <li key={c?.pillar ?? i}>
              {c ? (
                <Link href={`/${locale}/empresa/${c.company.slug}`} className="group block"
                  aria-label={`${t.pillars[c.pillar].label}: ${c.company.name}, ${fmtScore(c.value, locale)}`}>
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="text-sm font-bold">{t.pillars[c.pillar].label}</span>
                    <span className="flex min-w-0 items-baseline gap-1.5 text-right">
                      <Leader c={c} small />
                      <span className="font-serif text-2xl font-light leading-none tabular-nums">{fmtScore(c.value, locale)}</span>
                    </span>
                  </span>
                  <span className="mt-1.5 block h-3 overflow-hidden rounded-full bg-ink/10">
                    <span className={`qv-grow-x block h-full rounded-full ${c.value === top ? "bg-ink" : "bg-background"}`}
                      style={{ width: `${(c.value / 5) * 100}%`, animationDelay: `${0.2 + i * 0.1}s` }} />
                  </span>
                </Link>
              ) : (
                <span className="block h-9 animate-pulse rounded-xl bg-background/50" />
              )}
            </li>
          ))}
        </ol>

        {/* Ordenador: columnas, con el nombre completo del pilar en horizontal debajo. */}
        <div className="relative hidden sm:block">
          <div className="pointer-events-none absolute inset-x-0 bottom-8 top-[38%]" aria-hidden>
            {[0, 25, 50, 75].map((p) => <span key={p} className="absolute inset-x-0 border-t border-dashed border-ink/15" style={{ top: `${p}%` }} />)}
          </div>
          <ol className="relative grid grid-cols-5 items-end gap-3">
            {(items ?? Array.from({ length: 5 }, () => null)).map((c, i) => (
              <li key={c?.pillar ?? i} className="flex h-[20rem] min-w-0 flex-col justify-end">
                {c ? (
                  <Link href={`/${locale}/empresa/${c.company.slug}`} className="group flex h-full flex-col justify-end"
                    aria-label={`${t.pillars[c.pillar].label}: ${c.company.name}, ${fmtScore(c.value, locale)}`}>
                    <span className="qv-up mb-2 block px-0.5 text-center" style={{ animationDelay: `${0.5 + i * 0.1}s` }}>
                      <Leader c={c} />
                      <span className="block font-serif text-[2.6rem] font-light leading-none tabular-nums">{fmtScore(c.value, locale)}</span>
                    </span>
                    <span className={`qv-grow block rounded-t-xl transition-[filter,transform] duration-300 group-hover:-translate-y-1 group-hover:brightness-105 ${c.value === top ? "bg-ink" : "bg-background"}`}
                      style={{ height: `${(c.value / 5) * 58}%`, animationDelay: `${0.2 + i * 0.1}s` }} />
                    <span className="mt-2 block h-6 text-center text-sm font-bold">{t.pillars[c.pillar].label}</span>
                  </Link>
                ) : (
                  <span className="block h-1/2 animate-pulse rounded-t-xl bg-background/50" />
                )}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

/** Nombre de la empresa líder o, si la ha subido al reclamar su ficha, su logo. */
function Leader({ c, small }: { c: PillarChampion; small?: boolean }) {
  if (c.company.logo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={c.company.logo} alt={c.company.name} loading="lazy"
      className={small ? "h-5 max-w-[6rem] object-contain" : "mx-auto h-10 w-full max-w-[5.5rem] object-contain"} />;
  }
  return small ? (
    <span className="truncate text-xs font-semibold">{c.company.name} <span aria-hidden>{flag(c.company.country)}</span></span>
  ) : (
    <span className="block">
      <span className="line-clamp-2 break-words text-sm font-bold leading-tight">{c.company.name}</span>
      <span className="text-xs">{flag(c.company.country)}</span>
    </span>
  );
}
