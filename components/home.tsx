"use client";

import { PILLARS } from "@/lib/domain";
import { useI18n } from "@/components/i18n-provider";
import { VerifiedSeal } from "@/components/brand";
import { RankingPanel } from "@/components/ranking-panel";

export function Home() {
  const { t } = useI18n();
  return (
    <>
      <section className="space-y-3">
        <VerifiedSeal label={t.hero.badge} />
        <h1 className="text-balance text-[2rem] font-medium leading-[1.12] text-ink sm:text-[2.6rem]">{t.hero.title}</h1>
        <p className="max-w-xl text-pretty text-muted-foreground">{t.hero.subtitle}</p>
        <ul className="flex flex-wrap gap-1.5 pt-1">
          {PILLARS.map((p) => (
            <li key={p.key} title={t.pillars[p.key].hint} className="rounded-md border bg-surface px-2 py-1 text-xs font-medium text-ink">
              {t.pillars[p.key].label}
            </li>
          ))}
        </ul>
      </section>
      <RankingPanel />
    </>
  );
}
