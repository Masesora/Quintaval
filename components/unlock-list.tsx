"use client";

import Link from "next/link";
import type { PublicCompany } from "@/lib/domain";
import { flag } from "@/lib/data/catalog";
import { useI18n } from "@/components/i18n-provider";
import { UnlockProgress } from "@/components/unlock-progress";
import { cn, fmtScore, scoreText } from "@/lib/utils";

export function UnlockList({ items, flashed }: { items: PublicCompany[]; flashed: Set<string> }) {
  const { t, locale, countryName, sectorName } = useI18n();
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="unlock-title" className="space-y-3">
      <div>
        <h2 id="unlock-title" className="text-xl font-medium text-ink">{t.unlock.title}</h2>
        <p className="text-sm text-muted-foreground">{t.unlock.subtitle}</p>
      </div>
      <ul className="divide-y overflow-hidden rounded-xl border bg-background shadow-card">
        {items.map((c) => (
          <li key={c.id} className={cn(flashed.has(c.id) && "animate-flash")}>
            <Link href={`/${locale}/empresa/${c.slug}`} className="block space-y-2 px-4 py-3.5 transition-colors hover:bg-surface sm:px-5">
              <span className="flex items-center gap-1.5">
                <span className="truncate font-medium text-ink">{c.name}</span>
                <span role="img" aria-label={countryName(c.country)}>{flag(c.country)}</span>
                <span className="truncate text-xs text-muted-foreground">· {sectorName(c.sector)}</span>
                {c.overall != null && (
                  <span className={cn("ml-auto shrink-0 font-semibold tabular-nums", scoreText(c.overall))}>{fmtScore(c.overall, locale)}</span>
                )}
              </span>
              <UnlockProgress company={c} compact />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
