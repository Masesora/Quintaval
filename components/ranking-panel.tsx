"use client";

import { useEffect, useState } from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
import type { RankingOrder } from "@/lib/domain";
import { COUNTRY_CODES, SECTOR_CODES } from "@/lib/data/catalog";
import { useDebounced } from "@/hooks/use-debounced";
import { useRanking } from "@/hooks/use-ranking";
import { useI18n } from "@/components/i18n-provider";
import { useRateFlow } from "@/components/app-shell";
import { Select } from "@/components/ui/select";
import { Trend } from "@/components/trend";
import { PillarChampions } from "@/components/pillar-champions";
import { flag } from "@/lib/data/catalog";
import type { HomeData } from "@/lib/server/public-company";
import { CompanyRow } from "@/components/company-row";
import { UnlockList } from "@/components/unlock-list";
import { cn, fmtScore } from "@/lib/utils";

export function RankingPanel({ q = "", initial }: { q?: string; initial?: HomeData | null }) {
  const { t, f, n, locale, countryName, sectorName } = useI18n();
  const { voted } = useRateFlow();
  const [country, setCountry] = useState("");
  const [sector, setSector] = useState("");
  const [order, setOrder] = useState<RankingOrder>("best");
  const dq = useDebounced(q, 180);
  const { items, candidates, stats, loading, error, live, flashed, reload } = useRanking({ q: dq, country, sector, order }, 10, initial?.ranking);
  const filtered = !!(dq || country || sector);
  const launch = !loading && !error && items.length === 0 && !filtered;

  // Tras votar, refrescar ranking y candidatas
  useEffect(() => { if (voted > 0) void reload(); }, [voted, reload]);

  // Cinta en vivo: lo que cambia. Primero los votos recién llegados, luego las que más se mueven en 7 días
  const pool = [...items, ...candidates].filter((c) => c.overall != null);
  const tape = [
    ...pool.filter((c) => flashed.has(c.id)),
    ...pool.filter((c) => !flashed.has(c.id) && c.trend != null && Math.abs(c.trend) >= 0.05)
      .sort((a, b) => Math.abs(b.trend!) - Math.abs(a.trend!)),
  ].slice(0, 10);
  const today = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());

  return (
    <div className="!mt-0 space-y-8">
      <div className="mx-[calc(50%-50vw)] flex items-center overflow-hidden bg-brand-vivid py-2.5 text-[13px] tabular-nums text-ink">
        <span className="relative z-10 flex shrink-0 items-center gap-1.5 bg-brand-vivid pl-4 pr-3 font-bold tracking-[0.14em] text-ink sm:pl-8">
          <span className={cn("h-2 w-2 rounded-full bg-accent ring-2 ring-ink/15", live && "qv-dot")} aria-hidden />{t.hero.live}
        </span>
        <div className="min-w-0 flex-1 overflow-hidden" aria-hidden={tape.length > 0}>
          {tape.length === 0 && <span className="pl-1 text-ink/70">{t.hero.tickerEmpty}</span>}
          {tape.length > 0 && (
            <div className="qv-ticker flex w-max gap-7 whitespace-nowrap">
              {[...tape, ...tape].map((c, i) => (
                <span key={`${c.id}-${i}`} className="inline-flex items-center gap-1.5">
                  {c.name} <b>{fmtScore(c.overall, locale)}</b>
                  {flashed.has(c.id)
                    ? <span className="font-semibold">● {t.hero.tickerVote}</span>
                    : <><Trend value={c.trend} className="[&]:text-ink" /> <span className="text-ink/60">{t.hero.tickerWeek}</span></>}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      <nav aria-label={t.ranking.countryTabs} className="qv-noscroll -mx-4 flex gap-2 overflow-x-auto px-4">
        {["", ...COUNTRY_CODES].map((code) => (
          <button key={code || "all"} type="button" onClick={() => setCountry(code)} aria-pressed={country === code}
            className={cn("flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-semibold transition-colors",
              country === code ? "border-ink bg-ink text-background" : "border-ink/20 text-ink hover:border-ink/50")}>
            <span aria-hidden>{code ? flag(code) : "🌐"}</span>{code ? countryName(code) : t.ranking.allCountries}
          </button>
        ))}
      </nav>

      <PillarChampions country={country} refresh={voted} initial={initial?.champions} />

      {launch && <UnlockList items={candidates} flashed={flashed} />}

      <section aria-labelledby="ranking-title" className="space-y-3">
        <header className="border-b-[3px] border-double border-ink pb-2">
          <div className="flex justify-between text-[11px] font-bold uppercase tracking-[0.14em]">
            <span>{today}</span>
            <span className="inline-flex items-center gap-1.5 text-brand" aria-live="polite">
              <span className={cn("h-2 w-2 rounded-full bg-brand", live && "qv-dot")} aria-hidden />{live ? t.ranking.live : t.ranking.connecting}
            </span>
          </div>
          <h2 id="ranking-title" className="mt-1.5 font-serif text-[2.9rem] font-medium leading-none tracking-[-0.03em] text-ink">
            {t.ranking.title} <em className="font-normal">{t.ranking.titleEm}</em>
          </h2>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {t.ranking.subtitle}{country && <> · <span aria-hidden>{flag(country)}</span> {countryName(country)}</>}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <div role="tablist" aria-label={t.ranking.orderLabel} className="flex gap-4 text-sm font-semibold">
              {([["best", t.ranking.best, TrendingUp], ["worst", t.ranking.worst, TrendingDown]] as const).map(([k, label, Icon]) => (
                <button key={k} role="tab" aria-selected={order === k} onClick={() => setOrder(k)}
                  className={cn("inline-flex items-center gap-1.5 border-b-2 pb-1 transition-colors",
                    order === k ? "border-accent text-ink" : "border-transparent text-muted-foreground hover:text-ink")}>
                  <Icon className="h-3.5 w-3.5" aria-hidden /> {label}
                </button>
              ))}
            </div>
            <div className="ml-auto w-full sm:w-56">
              <Select label={t.ranking.sector} value={sector} onChange={setSector} placeholder={t.ranking.allSectors}
                options={SECTOR_CODES.map((s) => ({ value: s, label: sectorName(s) }))} />
            </div>
          </div>
        </header>

        {error ? (
          <div className="p-6 text-center text-sm">
            <p className="text-accent-ink">{t.errors[error]}</p>
            <button onClick={() => void reload()} className="mt-2 font-medium text-brand underline">{t.ranking.retry}</button>
          </div>
        ) : loading && items.length === 0 ? (
          <ul aria-busy className="divide-y">
            {Array.from({ length: 6 }).map((_, i) => (
              <li key={i} className="flex items-center gap-3 py-4">
                <span className="h-6 w-8 animate-pulse rounded bg-track" />
                <span className="h-4 flex-1 animate-pulse rounded bg-track" />
                <span className="h-6 w-10 animate-pulse rounded bg-track" />
              </li>
            ))}
          </ul>
        ) : items.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{filtered ? t.ranking.empty : t.ranking.emptyLaunch}</p>
        ) : (
          <ol className={cn("divide-y divide-track transition-opacity", loading && "opacity-60")}>
            {items.map((c, i) => (
              <CompanyRow key={c.id} company={c} rank={c.bayes == null ? null : i + 1} flashed={flashed.has(c.id)} index={i} />
            ))}
          </ol>
        )}

        {stats && (
          <p className="text-center text-xs text-muted-foreground">
            {f(t.ranking.footer, { votes: n(stats.votes), companies: n(stats.companies) })}
          </p>
        )}
      </section>

      {!launch && <UnlockList items={candidates} flashed={flashed} />}
    </div>
  );
}
