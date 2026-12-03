"use client";

import { useEffect, useState } from "react";
import { Radio, Search, TrendingDown, TrendingUp } from "lucide-react";
import type { RankingOrder } from "@/lib/domain";
import { COUNTRY_CODES, SECTOR_CODES } from "@/lib/data/catalog";
import { useDebounced } from "@/hooks/use-debounced";
import { useRanking } from "@/hooks/use-ranking";
import { useI18n } from "@/components/i18n-provider";
import { useRateFlow } from "@/components/app-shell";
import { Select } from "@/components/ui/select";
import { CompanyRow } from "@/components/company-row";
import { UnlockList } from "@/components/unlock-list";
import { cn } from "@/lib/utils";

export function RankingPanel() {
  const { t, f, n, countryName, sectorName } = useI18n();
  const { voted } = useRateFlow();
  const [q, setQ] = useState("");
  const [country, setCountry] = useState("");
  const [sector, setSector] = useState("");
  const [order, setOrder] = useState<RankingOrder>("best");
  const dq = useDebounced(q, 180);
  const { items, candidates, stats, loading, error, live, flashed, reload } = useRanking({ q: dq, country, sector, order });
  const filtered = !!(dq || country || sector);
  const launch = !loading && !error && items.length === 0 && !filtered;

  // Tras votar, refrescar ranking y candidatas
  useEffect(() => { if (voted > 0) void reload(); }, [voted, reload]);

  return (
    <div className="space-y-8">
      {launch && <UnlockList items={candidates} flashed={flashed} />}

      <section aria-labelledby="ranking-title" className="space-y-4">
        <h2 id="ranking-title" className="sr-only">{t.ranking.best}</h2>
        <div className="space-y-2">
          <label className="relative block">
            <span className="sr-only">{t.ranking.search}</span>
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" aria-hidden />
            <input type="search" inputMode="search" autoComplete="off" placeholder={t.ranking.search}
              value={q} onChange={(e) => setQ(e.target.value)} maxLength={80}
              className="h-10 w-full rounded-md border bg-background pl-9 pr-3 text-sm text-ink placeholder:text-muted-foreground" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <Select label={t.ranking.country} value={country} onChange={setCountry} placeholder={t.ranking.allCountries}
              options={COUNTRY_CODES.map((c) => ({ value: c, label: countryName(c) }))} />
            <Select label={t.ranking.sector} value={sector} onChange={setSector} placeholder={t.ranking.allSectors}
              options={SECTOR_CODES.map((s) => ({ value: s, label: sectorName(s) }))} />
          </div>
        </div>

        <div className="flex items-center justify-between">
          <div role="tablist" aria-label={t.ranking.orderLabel} className="inline-flex rounded-md border bg-surface p-0.5">
            {([["best", t.ranking.best, TrendingUp], ["worst", t.ranking.worst, TrendingDown]] as const).map(([k, label, Icon]) => (
              <button key={k} role="tab" aria-selected={order === k} onClick={() => setOrder(k)}
                className={cn("inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors",
                  order === k ? "bg-background text-ink shadow-card" : "text-muted-foreground hover:text-ink")}>
                <Icon className={cn("h-3.5 w-3.5", order === k && (k === "best" ? "text-brand" : "text-accent"))} aria-hidden /> {label}
              </button>
            ))}
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
            <Radio className={cn("h-3.5 w-3.5", live ? "text-brand" : "text-muted-foreground")} aria-hidden />
            {live ? t.ranking.live : t.ranking.connecting}
          </span>
        </div>

        <div className="overflow-hidden rounded-xl border bg-background shadow-card">
          {error ? (
            <div className="p-6 text-center text-sm">
              <p className="text-accent-ink">{t.errors[error]}</p>
              <button onClick={() => void reload()} className="mt-2 font-medium text-brand underline">{t.ranking.retry}</button>
            </div>
          ) : loading && items.length === 0 ? (
            <ul aria-busy className="divide-y">
              {Array.from({ length: 6 }).map((_, i) => (
                <li key={i} className="flex items-center gap-3 px-5 py-4">
                  <span className="h-4 w-4 animate-pulse rounded bg-track" />
                  <span className="h-4 flex-1 animate-pulse rounded bg-track" />
                  <span className="h-6 w-10 animate-pulse rounded bg-track" />
                </li>
              ))}
            </ul>
          ) : items.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted-foreground">{filtered ? t.ranking.empty : t.ranking.emptyLaunch}</p>
          ) : (
            <ol className={cn("divide-y transition-opacity", loading && "opacity-60")}>
              {items.map((c, i) => (
                <CompanyRow key={c.id} company={c} rank={c.bayes == null ? null : i + 1} flashed={flashed.has(c.id)} />
              ))}
            </ol>
          )}
        </div>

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
