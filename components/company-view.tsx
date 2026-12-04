"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Info, Scale } from "lucide-react";
import { LOW_VOTES_NOTICE, PILLARS, type CompanyDetail } from "@/lib/domain";
import { getBackend, type CompanyResult } from "@/lib/client/backend";
import { flag } from "@/lib/data/catalog";
import { cn, fmtScore } from "@/lib/utils";
import { useI18n } from "@/components/i18n-provider";
import { useRateFlow } from "@/components/app-shell";
import { ShareButton } from "@/components/share-button";
import { UnlockProgress } from "@/components/unlock-progress";

/**
 * Ficha de empresa. Llega renderizada desde el servidor (`initial`) para que
 * Google la indexe; en el cliente se actualiza en vivo y pide los pilares
 * (Give-to-Get, decidido en el servidor).
 */
export function CompanyView({ slug, initial }: { slug: string; initial: CompanyResult | null }) {
  const { t, f, n, locale, countryName, sectorName } = useI18n();
  const { voted, open, setPageTarget } = useRateFlow();
  const [data, setData] = useState<CompanyResult | null>(initial);
  const [detail, setDetail] = useState<CompanyDetail | null>(null);

  const load = useCallback(async () => {
    const backend = getBackend();
    const [c, d] = await Promise.all([backend.getCompany(slug), backend.getCompanyDetail(slug)]);
    setData(c);
    setDetail(d);
  }, [slug]);

  useEffect(() => { void load(); }, [load, voted]);
  useEffect(() => getBackend().subscribe((e) => {
    if (data?.company.id === e.id) void load();
  }, () => {}), [load, data?.company.id]);

  const c = data?.company;
  const target = c && data ? { slug: c.slug, name: c.name, votes: c.votes, acceptsWorkEmail: data.acceptsWorkEmail } : null;
  const targetKey = target ? `${target.slug}|${target.votes}|${target.acceptsWorkEmail}` : "";
  useEffect(() => {
    setPageTarget(target);
    return () => setPageTarget(null);
    // target se reconstruye en cada render: targetKey resume lo que importa
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setPageTarget, targetKey]);

  if (!data || !c) {
    return (
      <div className="space-y-3 py-10 text-center">
        <p className="text-ink">{t.company.notFound}</p>
        <Link href={`/${locale}`} className="text-sm font-medium text-brand underline">{t.company.back}</Link>
      </div>
    );
  }

  const one = (v: number) => fmtScore(v, locale);
  const path = `/${locale}/empresa/${c.slug}`;
  const votesLabel = c.votes === 1 ? t.company.voteOne : f(t.company.votes, { n: n(c.votes) });
  const proofs = [
    { key: "workEmail", value: c.proofs.workEmail, label: t.company.proofs.workEmail },
    { key: "officialRecord", value: c.proofs.officialRecord, label: t.company.proofs.officialRecord },
    { key: "employerDocument", value: c.proofs.employerDocument, label: t.company.proofs.employerDocument },
  ].filter((p) => p.value > 0);

  const tone = c.overall == null ? "plain" : c.overall >= 3.5 ? "good" : c.overall < 3 ? "low" : "plain";
  const skin = {
    good: { bg: "bg-brand text-white", bar: "#FFFFFF", low: "#FF4FA3", ring: "border-white/50 text-white" },
    low: { bg: "bg-accent text-ink", bar: "#182018", low: "#182018", ring: "border-ink/50 text-ink" },
    plain: { bg: "bg-surface text-ink", bar: "#3B4D3B", low: "#FF4FA3", ring: "border-ink/30 text-ink" },
  }[tone];
  const scores = detail?.scores ?? null;

  return (
    <article className="space-y-5">
      <section aria-labelledby="company-title" className={cn("-mt-6 mx-[calc(50%-50vw)] overflow-hidden", skin.bg)}>
        <div className="mx-auto max-w-3xl px-4 pt-4">
          <div className="flex items-center justify-between">
            <Link href={`/${locale}`} aria-label={t.company.back}
              className={cn("flex h-11 w-11 items-center justify-center rounded-full border-[1.5px]", skin.ring)}>
              <ArrowLeft className="h-5 w-5" aria-hidden />
            </Link>
            <span className="min-w-0 flex-1 truncate px-3 text-center text-[11px] font-bold uppercase tracking-[0.16em]">{sectorName(c.sector)} · {countryName(c.country)} <span aria-hidden>{flag(c.country)}</span></span>
            <ShareButton name={c.name} path={path} round className={skin.ring} />
          </div>

          <div className="qv-up mt-5">
            <h1 id="company-title" className="font-serif text-[2.5rem] font-medium leading-none tracking-[-0.03em]">{c.name}</h1>
            {c.overall != null ? (
              <div className="mt-1 flex items-end gap-4">
                <span className="font-serif text-[10rem] font-light leading-[0.82] tracking-[-0.06em] tabular-nums [animation-delay:.15s]"
                  aria-label={f(t.ranking.outOf5, { value: fmtScore(c.overall, locale) })}>{fmtScore(c.overall, locale)}</span>
                <span className="pb-3 text-[13px] leading-snug">
                  <b className="block text-[15px]">{t.company.outOf5}</b>
                  {votesLabel}
                  {data.rank && (
                    <span className={cn("mt-1.5 block w-fit rounded-sm px-2 py-0.5 text-[11px] font-bold tracking-wider",
                      tone === "low" ? "bg-ink text-white" : "bg-accent text-ink")}>
                      {f(t.company.rankBadge, { n: data.rank.country })}
                    </span>
                  )}
                </span>
              </div>
            ) : (
              <div className="mt-4 space-y-1 pb-2">
                <p className="text-lg">{t.company.noVotes}</p>
                <p className="text-sm opacity-80">{t.company.firstVote}</p>
              </div>
            )}
          </div>

          {c.overall != null && (
            <div className="relative mt-6">
              <div className="grid h-[280px] grid-cols-5 items-end gap-2">
                {PILLARS.map((p, i) => {
                  const v = scores ? scores[p.key] : c.overall!;
                  return (
                    <div key={p.key} className="flex h-full flex-col justify-end">
                      {scores && <span className="qv-up mb-1.5 text-center font-serif text-2xl" style={{ animationDelay: `${0.5 + i * 0.1}s` }}>{one(v)}</span>}
                      <div className={cn("qv-grow relative", !scores && "qv-hatch")}
                        style={{ height: `${(v / 5) * 100}%`, backgroundColor: scores ? (v < 3 ? skin.low : skin.bar) : undefined, color: skin.bar, animationDelay: `${0.35 + i * 0.1}s` }}>
                        {scores && (
                          <span className="absolute inset-x-0 bottom-2.5 flex justify-center">
                            <span className="rotate-180 text-[11px] font-bold tracking-[0.14em] [writing-mode:vertical-rl]"
                              style={{ color: tone === "good" ? (v < 3 ? "#182018" : "#3B4D3B") : tone === "low" ? "#FF4FA3" : (v < 3 ? "#182018" : "#FFFFFF") }}>
                              {t.pillars[p.key].label.toUpperCase()}
                            </span>
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              {!scores && detail?.locked && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <button type="button" onClick={() => open(target)}
                    className={cn("rounded-full px-5 py-3 text-sm font-bold shadow-lg", tone === "good" ? "bg-white text-brand" : "bg-ink text-white")}>
                    {t.company.quintetoLocked}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="bg-ink text-white">
          <div className="mx-auto max-w-3xl space-y-3 px-4 py-4">
            {(proofs.length > 0 || c.proofs.unproven > 0) && (
              <p className="text-xs leading-relaxed text-white/75">
                {proofs.length > 0 && <><span className="font-semibold text-white">{t.company.proofsTitle}:</span> {proofs.map((p) => `${p.label} (${n(p.value)})`).join(" · ")}. </>}
                {c.proofs.unproven > 0 && (c.proofs.unproven === 1 ? t.company.unprovenOne : f(t.company.unproven, { n: n(c.proofs.unproven) }))}
              </p>
            )}
            <Link href={`/${locale}/comparar?a=${c.slug}`}
              className="flex h-12 items-center justify-center gap-2 rounded-full border-[1.5px] border-white/55 text-sm font-semibold hover:border-white">
              <Scale className="h-4 w-4" aria-hidden /> {t.company.compare}
            </Link>
          </div>
        </div>
      </section>

      {c.votes > 0 && c.votes < LOW_VOTES_NOTICE && <p className="text-xs text-muted-foreground">{t.company.lowVotes}</p>}
      {c.overall != null && !c.inRanking && <UnlockProgress company={c} />}
      {c.provisional && (
        <p className="flex gap-2 text-xs text-muted-foreground"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {t.company.provisional}</p>
      )}
    </article>
  );
}
