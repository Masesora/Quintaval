"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Info, Scale } from "lucide-react";
import { LOW_VOTES_NOTICE, PILLARS, type CompanyDetail, type PillarScores } from "@/lib/domain";
import { getBackend, type CompanyResult } from "@/lib/client/backend";
import { flag } from "@/lib/data/catalog";
import { cn, fmtScore, scoreText } from "@/lib/utils";
import { useI18n } from "@/components/i18n-provider";
import { useRateFlow } from "@/components/app-shell";
import { VerifiedSeal } from "@/components/brand";
import { Stars } from "@/components/stars";
import { RadarChart } from "@/components/radar-chart";
import { PillarBars } from "@/components/pillar-bars";
import { PillarGate } from "@/components/pillar-gate";
import { ShareButton } from "@/components/share-button";
import { UnlockProgress } from "@/components/unlock-progress";
import { Button } from "@/components/ui/button";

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

  const labels = Object.fromEntries(PILLARS.map((p) => [p.key, t.pillars[p.key].label])) as Record<keyof PillarScores, string>;
  const one = (v: number) => fmtScore(v, locale);
  const path = `/${locale}/empresa/${c.slug}`;
  const votesLabel = c.votes === 1 ? t.company.voteOne : f(t.company.votes, { n: n(c.votes) });
  const proofs = [
    { key: "workEmail", value: c.proofs.workEmail, label: t.company.proofs.workEmail },
    { key: "officialRecord", value: c.proofs.officialRecord, label: t.company.proofs.officialRecord },
    { key: "employerDocument", value: c.proofs.employerDocument, label: t.company.proofs.employerDocument },
  ].filter((p) => p.value > 0);

  return (
    <article className="space-y-6">
      <Link href={`/${locale}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-brand">
        <ArrowLeft className="h-4 w-4" aria-hidden /> {t.company.back}
      </Link>

      <header className="space-y-2">
        <h1 className="text-[2rem] font-medium leading-tight text-ink">
          {c.name} <span role="img" aria-label={countryName(c.country)} className="align-middle text-2xl">{flag(c.country)}</span>
        </h1>
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>{sectorName(c.sector)}</span><span aria-hidden>·</span><span>{countryName(c.country)}</span>
          {c.votes > 0 && <VerifiedSeal size="sm" label={votesLabel} />}
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button variant="cta" size="sm" onClick={() => open(target)}>{t.company.rate}</Button>
          <ShareButton name={c.name} path={path} />
          <Link href={`/${locale}/comparar?a=${c.slug}`}
            className="inline-flex h-8 items-center gap-2 rounded-md border border-brand-200 px-3 text-sm font-semibold text-brand hover:bg-brand-50">
            <Scale className="h-4 w-4" aria-hidden /> {t.company.compare}
          </Link>
        </div>
      </header>

      <section aria-labelledby="score-title" className="rounded-xl border bg-background p-5 shadow-card">
        <h2 id="score-title" className="text-sm font-sans font-medium text-muted-foreground">{t.company.scoreTitle}</h2>
        {c.overall != null ? (
          <>
            <div className="mt-2 flex items-end justify-between gap-4">
              <div>
                <p className={cn("font-serif text-5xl font-medium leading-none tabular-nums", scoreText(c.overall))}>{fmtScore(c.overall, locale)}</p>
                <Stars value={c.overall} size={16} className="mt-2" label={f(t.ranking.outOf5, { value: fmtScore(c.overall, locale) })} />
              </div>
              {data.rank && (
                <p className="text-right text-sm text-ink-soft">{f(t.flow.done.rank, { country: data.rank.country, global: data.rank.global })}</p>
              )}
            </div>
            {c.votes < LOW_VOTES_NOTICE && <p className="mt-3 text-xs text-muted-foreground">{t.company.lowVotes}</p>}
            {!c.inRanking && <div className="mt-4"><UnlockProgress company={c} /></div>}
          </>
        ) : (
          <div className="mt-3 space-y-1">
            <p className="text-ink">{t.company.noVotes}</p>
            <p className="text-sm text-muted-foreground">{t.company.firstVote}</p>
          </div>
        )}
        {(proofs.length > 0 || c.proofs.unproven > 0) && (
          <div className="mt-4 border-t pt-3 text-xs text-muted-foreground">
            {proofs.length > 0 && (
              <p>
                <span className="font-medium text-ink-soft">{t.company.proofsTitle}: </span>
                {proofs.map((p) => `${p.label} (${n(p.value)})`).join(" · ")}
              </p>
            )}
            {c.proofs.unproven > 0 && (
              <p className="mt-1">{c.proofs.unproven === 1 ? t.company.unprovenOne : f(t.company.unproven, { n: n(c.proofs.unproven) })}</p>
            )}
          </div>
        )}
      </section>

      {c.overall != null && (
        <section aria-labelledby="pillars-title" className="space-y-3">
          <h2 id="pillars-title" className="text-xl font-medium text-ink">{t.company.pillarsTitle}</h2>
          {detail?.scores ? (
            <div className="grid gap-5 rounded-xl border bg-background p-5 shadow-card sm:grid-cols-[300px_1fr]">
              <div className="flex justify-center"><RadarChart scores={detail.scores} labels={labels} format={one} /></div>
              <div className="flex flex-col justify-center"><PillarBars scores={detail.scores} labels={labels} format={one} /></div>
            </div>
          ) : detail?.locked ? (
            <PillarGate onRate={() => open(target)} />
          ) : null}
        </section>
      )}

      {c.provisional && (
        <p className="flex gap-2 text-xs text-muted-foreground"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {t.company.provisional}</p>
      )}
    </article>
  );
}
