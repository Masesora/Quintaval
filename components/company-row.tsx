"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { LOW_SCORE, cn, fmtScore, scoreText } from "@/lib/utils";
import type { PublicCompany } from "@/lib/domain";
import { flag } from "@/lib/data/catalog";
import { useI18n } from "@/components/i18n-provider";
import { Stars } from "@/components/stars";
import { VerifiedSeal } from "@/components/brand";

/** Fila del ranking. Sin pilares: el desglose vive en la ficha (Give-to-Get). */
export function CompanyRow({ company: c, rank, flashed }: { company: PublicCompany; rank: number | null; flashed: boolean }) {
  const { t, f, n, locale, countryName, sectorName } = useI18n();
  const low = c.overall != null && c.overall < LOW_SCORE;
  return (
    <li className={cn("animate-fade-up", flashed && "animate-flash")}>
      <Link href={`/${locale}/empresa/${c.slug}`}
        className="grid grid-cols-[2rem_1fr_auto] items-center gap-3 px-4 py-3.5 transition-colors hover:bg-surface sm:px-5">
        <span className="font-serif text-lg tabular-nums text-muted-foreground">{rank ?? "·"}</span>
        <span className="min-w-0">
          <span className="flex items-center gap-1.5">
            <span className="truncate font-medium text-ink">{c.name}</span>
            <span role="img" aria-label={countryName(c.country)} title={countryName(c.country)}>{flag(c.country)}</span>
            {low && <span className="h-2 w-2 shrink-0 rounded-full bg-accent" aria-hidden />}
          </span>
          <span className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
            <span className="truncate">{sectorName(c.sector)}</span>
            <VerifiedSeal size="sm" label={n(c.votes)} />
          </span>
        </span>
        <span className="flex items-center gap-2">
          <span className="text-right">
            <span className={cn("block text-lg font-semibold leading-none tabular-nums", scoreText(c.overall))}>
              {fmtScore(c.overall, locale)}
            </span>
            <Stars value={c.overall} size={11} className="mt-1"
              label={c.overall == null ? t.ranking.unrated : f(t.ranking.outOf5, { value: fmtScore(c.overall, locale) })} />
          </span>
          <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
        </span>
      </Link>
    </li>
  );
}
