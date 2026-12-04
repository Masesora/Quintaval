"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { PILLARS, type CompanyDetail, type PublicCompany } from "@/lib/domain";
import { getBackend } from "@/lib/client/backend";
import { cn, fmtScore } from "@/lib/utils";
import { useI18n } from "@/components/i18n-provider";
import { useRateFlow } from "@/components/app-shell";
import { CompanyPicker } from "@/components/company-picker";

interface Side { company: PublicCompany | null; detail: CompanyDetail | null }
const EMPTY: Side = { company: null, detail: null };

/**
 * Duelo: dos mitades (turquesa contra rosa) con la nota de cada empresa y,
 * debajo, un tira y afloja por pilar: cada barra crece desde el centro hacia
 * su lado. Los pilares solo se ven con Give-to-Get; si no, barras rayadas.
 */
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

  const one = (v: number | null | undefined) => fmtScore(v ?? null, locale);
  const both = !!(a.company && b.company);
  const sa = a.detail?.scores ?? null;
  const sb = b.detail?.scores ?? null;
  const full = !!(sa && sb);
  const locked = both && !full && !!(a.detail?.locked || b.detail?.locked);

  let winsA = 0, winsB = 0;
  if (full) for (const p of PILLARS) { if (sa![p.key] > sb![p.key]) winsA++; else if (sb![p.key] > sa![p.key]) winsB++; }
  const ov = (c: PublicCompany | null) => c?.overall ?? null;
  const leadA = both && ov(a.company) != null && ov(b.company) != null && ov(a.company)! > ov(b.company)!;
  const leadB = both && ov(a.company) != null && ov(b.company) != null && ov(b.company)! > ov(a.company)!;

  const half = (side: Side, tone: "a" | "b", lead: boolean) => (
    <div className={cn("flex min-h-[190px] flex-col justify-between p-4 text-ink sm:p-6", tone === "a" ? "bg-brand-vivid" : "bg-accent text-right")}>
      <p className="text-[11px] font-bold uppercase tracking-[0.16em] opacity-75">{tone === "a" ? t.versus.pickA : t.versus.pickB}</p>
      {side.company ? (
        <div className="qv-up">
          <p className="truncate font-serif text-xl font-medium leading-tight sm:text-2xl">{side.company.name}</p>
          <p className="font-serif text-[4.5rem] font-light leading-[0.85] tracking-[-0.05em] tabular-nums sm:text-[6rem]">
            {side.company.overall == null ? "–" : one(side.company.overall)}
          </p>
          <p className={cn("mt-1 h-5 text-[11px] font-bold uppercase tracking-[0.14em]", !lead && "invisible")}>● {t.versus.winner}</p>
        </div>
      ) : (
        <p className="font-serif text-3xl font-light opacity-50">?</p>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <header className="border-b-[3px] border-double border-ink pb-2">
        <h1 className="font-serif text-[2.9rem] font-medium leading-none tracking-[-0.03em] text-ink">
          {t.versus.title} <em className="font-normal">{t.versus.titleEm}</em>
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">{t.versus.subtitle}</p>
      </header>

      <div className="grid gap-3 sm:grid-cols-2">
        <CompanyPicker label={t.versus.pickA} value={a.company} onChange={(c) => setSlug("a", c)} accent="brand" />
        <CompanyPicker label={t.versus.pickB} value={b.company} onChange={(c) => setSlug("b", c)} accent="accent" />
      </div>

      <section aria-label={t.versus.title} className="relative -mx-4 grid grid-cols-2 sm:mx-0 sm:overflow-hidden sm:rounded-2xl">
        {half(a, "a", leadA)}
        {half(b, "b", leadB)}
        <span className="absolute left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-4 border-background bg-ink font-serif text-lg font-semibold italic text-background" aria-hidden>
          {t.versus.vs}
        </span>
      </section>

      {!both ? (
        <p className="py-4 text-center text-sm text-muted-foreground">{t.versus.empty}</p>
      ) : (
        <section aria-label={t.versus.aspect} className="space-y-1">
          <ul className="relative divide-y divide-track">
            {PILLARS.map((p, i) => {
              const va = full ? sa![p.key] : ov(a.company);
              const vb = full ? sb![p.key] : ov(b.company);
              const winA = full && va! > vb!;
              const winB = full && vb! > va!;
              return (
                <li key={p.key} className="py-3">
                  <p className="mb-1.5 text-center text-[11px] font-bold uppercase tracking-[0.16em] text-ink-soft">{t.pillars[p.key].label}</p>
                  <div className="grid grid-cols-[2.5rem_1fr_1fr_2.5rem] items-center gap-2">
                    <span className={cn("font-serif text-xl tabular-nums", winA ? "font-semibold text-ink" : "text-muted-foreground")}>{full ? one(va) : ""}</span>
                    <span className="flex h-6 justify-end overflow-hidden rounded-l-sm bg-track">
                      {va != null && (
                        <span className={cn("qv-grow-x h-full rounded-l-sm", full ? "bg-brand-vivid" : "qv-hatch text-brand")}
                          style={{ width: `${(va / 5) * 100}%`, animationDelay: `${0.15 + i * 0.08}s` }} />
                      )}
                    </span>
                    <span className="flex h-6 overflow-hidden rounded-r-sm bg-track">
                      {vb != null && (
                        <span className={cn("qv-grow-x h-full rounded-r-sm", full ? "bg-accent" : "qv-hatch text-accent-ink")}
                          style={{ width: `${(vb / 5) * 100}%`, animationDelay: `${0.15 + i * 0.08}s` }} />
                      )}
                    </span>
                    <span className={cn("text-right font-serif text-xl tabular-nums", winB ? "font-semibold text-ink" : "text-muted-foreground")}>{full ? one(vb) : ""}</span>
                  </div>
                </li>
              );
            })}
            {locked && (
              <li className="absolute inset-0 flex items-center justify-center border-0">
                <button type="button" onClick={() => open()} className="rounded-full bg-ink px-5 py-3 text-sm font-bold text-background shadow-lg">
                  {t.versus.unlock}
                </button>
              </li>
            )}
          </ul>
          {full && (
            <p className="border-t-[3px] border-double border-ink pt-3 text-center font-serif text-xl text-ink">
              {winsA === winsB ? t.versus.tie
                : f(t.versus.wins, { name: (winsA > winsB ? a.company! : b.company!).name, n: Math.max(winsA, winsB) })}
            </p>
          )}
          {!full && !locked && <p className="text-center text-sm text-muted-foreground">{t.versus.noData}</p>}
        </section>
      )}
    </div>
  );
}
