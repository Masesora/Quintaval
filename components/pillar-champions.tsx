"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { PillarChampion } from "@/lib/domain";
import { getBackend } from "@/lib/client/backend";
import { flag } from "@/lib/data/catalog";
import { fmtScore } from "@/lib/utils";
import { useI18n } from "@/components/i18n-provider";

/**
 * Las campeonas de cada pilar: enseña qué se vota (los cinco aspectos y qué
 * significan) y quién lidera cada uno. Solo revela el pilar que lidera cada empresa.
 */
export function PillarChampions({ country, refresh }: { country: string; refresh: number }) {
  const { t, locale } = useI18n();
  const [items, setItems] = useState<PillarChampion[] | null>(null);

  useEffect(() => {
    let alive = true;
    void getBackend().champions(country).then((c) => { if (alive) setItems(c); }).catch(() => { if (alive) setItems([]); });
    return () => { alive = false; };
  }, [country, refresh]);

  return (
    <section aria-labelledby="champions-title" className="space-y-3">
      <header>
        <h2 id="champions-title" className="font-serif text-[2rem] font-medium leading-none tracking-[-0.03em] text-ink">
          {t.ranking.championsTitle} <em className="font-normal">{t.ranking.championsEm}</em>
        </h2>
        <p className="mt-1.5 text-sm text-muted-foreground">{t.ranking.championsSubtitle}</p>
      </header>
      {items && items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t.ranking.championsEmpty}</p>
      ) : (
        <ol className="qv-noscroll -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1">
          {(items ?? Array.from({ length: 5 }, () => null)).map((c, i) => (
            <li key={c?.pillar ?? i} className="qv-up w-[11.5rem] shrink-0 snap-start" style={{ animationDelay: `${i * 0.06}s` }}>
              {c ? (
                <Link href={`/${locale}/empresa/${c.company.slug}`}
                  className="flex h-full flex-col justify-between rounded-xl bg-ink p-4 text-background transition-transform active:scale-[0.98]">
                  <span>
                    <span className="block text-[11px] font-bold uppercase tracking-[0.16em] text-brand-vivid">{t.pillars[c.pillar].label}</span>
                    <span className="mt-1 block text-xs leading-snug text-background/70">{t.pillars[c.pillar].hint}</span>
                  </span>
                  <span className="mt-4 flex items-end justify-between gap-2">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{c.company.name}</span>
                      <span className="text-xs text-background/60" aria-hidden>{flag(c.company.country)}</span>
                    </span>
                    <span className="font-serif text-4xl font-light leading-none tabular-nums">{fmtScore(c.value, locale)}</span>
                  </span>
                </Link>
              ) : (
                <span className="block h-[9.5rem] animate-pulse rounded-xl bg-track" />
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
