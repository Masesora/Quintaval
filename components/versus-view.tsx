"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { PILLARS, type CompanyDetail, type PillarScores, type PublicCompany } from "@/lib/domain";
import { getBackend } from "@/lib/client/backend";
import { cn, fmtScore, scoreText } from "@/lib/utils";
import { useI18n } from "@/components/i18n-provider";
import { useRateFlow } from "@/components/app-shell";
import { CompanyPicker } from "@/components/company-picker";
import { RadarChart } from "@/components/radar-chart";
import { PillarGate } from "@/components/pillar-gate";
import { Stars } from "@/components/stars";

interface Side { company: PublicCompany | null; detail: CompanyDetail | null }
const EMPTY: Side = { company: null, detail: null };

export function VersusView() {
  const { t, f, locale } = useI18n();
  const { voted, open } = useRateFlow();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [a, setA] = useState<Side>(EMPTY);
  const [b, setB] = useState<Side>(EMPTY);

  const fetchSide = useCallback(async (slug: string | null): Promise<Side> => {
    if (!slug) return EMPTY;
    const backend = getBackend();
    const [c, d] = await Promise.all([backend.getCompany(slug), backend.getCompanyDetail(slug)]);
    return { company: c?.company ?? null, detail: d };
  }, []);

  const slugA = params.get("a");
  const slugB = params.get("b");
  useEffect(() => { void fetchSide(slugA).then(setA); }, [slugA, fetchSide, voted]);
  useEffect(() => { void fetchSide(slugB).then(setB); }, [slugB, fetchSide, voted]);

  const setSlug = (key: "a" | "b", c: PublicCompany | null) => {
    const next = new URLSearchParams(params);
    if (c) next.set(key, c.slug); else next.delete(key);
    router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false });
  };

  const labels = Object.fromEntries(PILLARS.map((p) => [p.key, t.pillars[p.key].label])) as Record<keyof PillarScores, string>;
  const one = (v: number) => fmtScore(v, locale);
  const both = a.company && b.company;
  const locked = !!(a.detail?.locked || b.detail?.locked);
  const sa = a.detail?.scores ?? null;
  const sb = b.detail?.scores ?? null;

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-[2rem] font-medium leading-tight text-ink">{t.versus.title}</h1>
        <p className="text-muted-foreground">{t.versus.subtitle}</p>
      </header>

      <div className="grid gap-3 sm:grid-cols-2">
        <CompanyPicker label={t.versus.pickA} value={a.company} onChange={(c) => setSlug("a", c)} accent="brand" />
        <CompanyPicker label={t.versus.pickB} value={b.company} onChange={(c) => setSlug("b", c)} accent="accent" />
      </div>

      {!both ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{t.versus.empty}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            {[a.company!, b.company!].map((c, i) => (
              <div key={c.id} className={cn("rounded-xl border bg-background p-4 shadow-card", i === 0 ? "border-t-4 border-t-brand" : "border-t-4 border-t-accent")}>
                <p className="truncate font-medium text-ink">{c.name}</p>
                <p className={cn("mt-1 font-serif text-3xl font-medium tabular-nums", scoreText(c.overall))}>{fmtScore(c.overall, locale)}</p>
                {c.overall != null
                  ? <Stars value={c.overall} size={12} label={f(t.ranking.outOf5, { value: fmtScore(c.overall, locale) })} />
                  : <p className="text-xs text-muted-foreground">{t.versus.noData}</p>}
              </div>
            ))}
          </div>

          {locked ? (
            <PillarGate onRate={() => open()} />
          ) : sa && sb ? (
            <div className="space-y-4 rounded-xl border bg-background p-5 shadow-card">
              <div className="flex justify-center"><RadarChart scores={sa} compare={sb} labels={labels} format={one} /></div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="py-2 font-medium">{t.versus.aspect}</th>
                    <th className="py-2 text-right font-medium"><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-brand align-middle" aria-hidden />{a.company!.name}</th>
                    <th className="py-2 text-right font-medium"><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm border-2 border-dashed border-accent align-middle" aria-hidden />{b.company!.name}</th>
                    <th className="py-2 text-right font-medium">{t.versus.diff}</th>
                  </tr>
                </thead>
                <tbody>
                  {PILLARS.map((p) => {
                    const d = Math.round((sa[p.key] - sb[p.key]) * 10) / 10 || 0; // evita "-0,0"
                    return (
                      <tr key={p.key} className="border-b last:border-0">
                        <td className="py-2 text-ink">{labels[p.key]}</td>
                        <td className="py-2 text-right tabular-nums text-ink">{one(sa[p.key])}</td>
                        <td className="py-2 text-right tabular-nums text-ink">{one(sb[p.key])}</td>
                        <td className={cn("py-2 text-right font-semibold tabular-nums", d > 0 ? "text-brand" : d < 0 ? "text-accent-ink" : "text-muted-foreground")}>
                          {d > 0 ? "+" : ""}{d.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="rounded-xl border bg-surface p-5 text-center text-sm text-muted-foreground">{t.versus.noData}</p>
          )}
        </>
      )}
    </div>
  );
}
