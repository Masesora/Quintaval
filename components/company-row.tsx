"use client";

import Link from "next/link";
import { LOW_SCORE, cn, fmtScore } from "@/lib/utils";
import type { PublicCompany } from "@/lib/domain";
import { useI18n } from "@/components/i18n-provider";
import { Quinteto } from "@/components/quinteto";

/**
 * Fila de la Bolsa del empleo. El quinteto va oculto (rayado, a la altura de
 * la nota global): los pilares solo se ven en la ficha y con Give-to-Get.
 */
export function CompanyRow({ company: c, rank, flashed, index = 0 }: { company: PublicCompany; rank: number | null; flashed: boolean; index?: number }) {
  const { t, f, n, locale, sectorName } = useI18n();
  const low = c.overall != null && c.overall < LOW_SCORE;
  return (
    <li className={cn("qv-up", flashed && "animate-flash")} style={{ animationDelay: `${Math.min(index, 12) * 0.05}s` }}>
      <Link href={`/${locale}/empresa/${c.slug}`}
        className="grid grid-cols-[2.75rem_1fr_2.75rem_3.5rem] items-center gap-2.5 py-3 transition-colors hover:bg-surface sm:gap-4">
        <span className={cn("font-serif text-[1.9rem] italic leading-none tabular-nums", rank != null && rank <= 3 ? "text-brand" : "text-muted-foreground")}>
          {rank != null ? String(rank).padStart(2, "0") : "·"}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-semibold text-ink">{c.name}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {f(t.ranking.votesSector, { votes: n(c.votes), sector: sectorName(c.sector) })}
          </span>
        </span>
        <span className="h-7">
          <Quinteto overall={c.overall} color={low ? "#B0175F" : "#0B625D"} gap={2} delay={0.2 + Math.min(index, 12) * 0.05} />
        </span>
        <span className="text-right">
          <span className={cn("block font-serif text-2xl font-semibold leading-none tabular-nums", low ? "text-accent-ink" : "text-ink")}
            aria-label={c.overall == null ? t.ranking.unrated : f(t.ranking.outOf5, { value: fmtScore(c.overall, locale) })}>
            {fmtScore(c.overall, locale)}
          </span>
        </span>
      </Link>
    </li>
  );
}
