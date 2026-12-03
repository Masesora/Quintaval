"use client";

import { Lock } from "lucide-react";
import { PILLARS, type PillarScores } from "@/lib/domain";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { RadarChart } from "@/components/radar-chart";

/** Botón en contorno: el CTA rosa de la pantalla es «Valorar». Radar de EJEMPLO (no son datos de la empresa) difuminado + CTA. El servidor no envió los pilares. */
const SAMPLE: PillarScores = { compensation: 3.4, balance: 2.8, leadership: 3.9, culture: 4.2, growth: 3.1 };

export function PillarGate({ onRate }: { onRate: () => void }) {
  const { t } = useI18n();
  const labels = Object.fromEntries(PILLARS.map((p) => [p.key, t.pillars[p.key].label])) as Record<keyof PillarScores, string>;
  return (
    <div className="relative overflow-hidden rounded-xl border bg-surface">
      <div className="pointer-events-none flex justify-center px-4 pt-4 opacity-70" aria-hidden>
        <RadarChart scores={SAMPLE} labels={labels} blurred />
      </div>
      <div className="relative -mt-10 space-y-3 bg-gradient-to-t from-surface via-surface to-transparent px-5 pb-5 pt-10 text-center">
        <Lock className="mx-auto h-5 w-5 text-brand" aria-hidden />
        <h3 className="text-lg font-medium text-ink">{t.company.lockedTitle}</h3>
        <p className="mx-auto max-w-sm text-sm text-ink-soft">{t.company.lockedBody}</p>
        <Button variant="outline" onClick={onRate}>{t.company.lockedCta}</Button>
      </div>
    </div>
  );
}
