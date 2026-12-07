"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { PillarChampion } from "@/lib/domain";
import { getBackend } from "@/lib/client/backend";
import { flag } from "@/lib/data/catalog";
import { cn, fmtScore } from "@/lib/utils";
import { useI18n } from "@/components/i18n-provider";

const ROTATE_MS = 3500;

/**
 * Mejor posicionadas por pilar: enseña qué se vota (los cinco aspectos y qué
 * significan) y qué empresa lidera cada uno. Solo revela el pilar que lidera.
 *
 * En pantallas anchas, los cinco a la vez. En el móvil, un carrusel que avanza
 * solo cada 3,5 s (se para al tocarlo) con cinco indicadores; cada tarjeta lleva
 * una barra que se llena hasta la nota.
 */
export function PillarChampions({ country, refresh }: { country: string; refresh: number }) {
  const { t, locale } = useI18n();
  const [items, setItems] = useState<PillarChampion[] | null>(null);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const track = useRef<HTMLOListElement>(null);

  useEffect(() => {
    let alive = true;
    void getBackend().champions(country).then((c) => { if (alive) setItems(c); }).catch(() => { if (alive) setItems([]); });
    return () => { alive = false; };
  }, [country, refresh]);

  // Carrusel automático (solo cuando hay desplazamiento horizontal, es decir, en el móvil)
  useEffect(() => {
    const el = track.current;
    if (!el || !items?.length || paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => {
      if (el.scrollWidth <= el.clientWidth + 4) return;
      const next = (active + 1) % items.length;
      const card = el.children[next] as HTMLElement | undefined;
      if (card) el.scrollTo({ left: card.offsetLeft - el.offsetLeft - 16, behavior: "smooth" });
    }, ROTATE_MS);
    return () => clearInterval(id);
  }, [items, active, paused]);

  const onScroll = () => {
    const el = track.current;
    if (!el) return;
    const cards = Array.from(el.children) as HTMLElement[];
    const x = el.scrollLeft + 16;
    let best = 0;
    cards.forEach((c, i) => { if (Math.abs(c.offsetLeft - el.offsetLeft - x) < Math.abs(cards[best]!.offsetLeft - el.offsetLeft - x)) best = i; });
    setActive(best);
  };

  const list = items ?? Array.from({ length: 5 }, () => null);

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
        <>
          <ol ref={track} onScroll={onScroll}
            onPointerDown={() => setPaused(true)} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
            className="qv-noscroll -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-1 md:mx-0 md:grid md:grid-cols-5 md:gap-2 md:overflow-visible md:px-0">
            {list.map((c, i) => (
              <li key={c?.pillar ?? i} className="qv-up w-[72%] shrink-0 snap-start sm:w-[45%] md:w-auto" style={{ animationDelay: `${i * 0.07}s` }}>
                {c ? (
                  <Link href={`/${locale}/empresa/${c.company.slug}`}
                    className="group flex h-full flex-col justify-between rounded-xl bg-ink p-4 text-background transition-transform hover:-translate-y-0.5 active:scale-[0.98] md:p-3">
                    <span>
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand-vivid md:text-[10px]">{t.pillars[c.pillar].label}</span>
                        <span className="font-serif text-xs italic text-background/50">{String(i + 1).padStart(2, "0")}</span>
                      </span>
                      <span className="mt-1 block text-xs leading-snug text-background/70 md:text-[11px]">{t.pillars[c.pillar].hint}</span>
                    </span>
                    <span className="mt-4 block">
                      <span className="flex items-end justify-between gap-2">
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold md:line-clamp-2 md:whitespace-normal md:text-[13px] md:leading-tight">{c.company.name}</span>
                          <span className="text-xs text-background/60">{flag(c.company.country)}</span>
                        </span>
                        <span className="font-serif text-4xl font-light leading-none tabular-nums md:text-3xl">{fmtScore(c.value, locale)}</span>
                      </span>
                      <span className="mt-3 block h-1.5 overflow-hidden rounded-full bg-background/15" aria-hidden>
                        <span className="qv-grow-x block h-full rounded-full bg-brand-vivid"
                          style={{ width: `${(c.value / 5) * 100}%`, animationDelay: `${0.3 + i * 0.12}s` }} />
                      </span>
                    </span>
                  </Link>
                ) : (
                  <span className="block h-[11rem] animate-pulse rounded-xl bg-track" />
                )}
              </li>
            ))}
          </ol>
          {items && items.length > 1 && (
            <div className="flex justify-center gap-1.5 md:hidden" aria-hidden>
              {items.map((c, i) => (
                <span key={c.pillar} className={cn("h-1.5 rounded-full transition-all duration-300", i === active ? "w-6 bg-ink" : "w-1.5 bg-ink/25")} />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
