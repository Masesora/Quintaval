"use client";

import { MIN_PUBLIC_VOTES, type PublicCompany } from "@/lib/domain";
import { useI18n } from "@/components/i18n-provider";
import { cn } from "@/lib/utils";

/** Votos que faltan para entrar en el ranking: verde sobre pista neutra. Sin rosa: no es una alerta. */
export function UnlockProgress({ company, compact = false }: { company: PublicCompany; compact?: boolean }) {
  const { t, f } = useI18n();
  const pct = Math.min(100, (company.votes / MIN_PUBLIC_VOTES) * 100);
  const label = company.unlockRemaining === 1
      ? (compact ? t.unlock.shortOne : t.unlock.remainingOne)
      : f(compact ? t.unlock.short : t.unlock.remaining, { n: company.unlockRemaining });
  return (
    <div className={cn("space-y-1.5", compact && "space-y-1")}>
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className={cn("text-ink-soft", compact && "truncate")}>{label}</span>
        <span className="shrink-0 tabular-nums text-muted-foreground">
          {f(t.unlock.progress, { votes: company.votes, min: MIN_PUBLIC_VOTES })}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-track" role="progressbar" aria-valuemin={0}
        aria-valuemax={MIN_PUBLIC_VOTES} aria-valuenow={Math.min(company.votes, MIN_PUBLIC_VOTES)} aria-label={label}>
        <span className="block h-full rounded-full bg-brand transition-[width] duration-700" style={{ width: `${Math.max(pct, 3)}%` }} />
      </div>
    </div>
  );
}
