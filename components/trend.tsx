"use client";

import { cn } from "@/lib/utils";
import { useI18n } from "@/components/i18n-provider";

/**
 * Cotización: cuánto ha subido o bajado la nota en 7 días.
 * ▲ turquesa profundo, ▼ rosa de texto, = gris. Sin histórico no se muestra nada.
 */
export function Trend({ value, className, compact }: { value: number | null | undefined; className?: string; compact?: boolean }) {
  const { t, f, locale } = useI18n();
  if (value == null) return null;
  const v = Math.round(value * 10) / 10;
  const abs = Math.abs(v).toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const label = v > 0 ? f(t.ranking.trendUp, { value: abs }) : v < 0 ? f(t.ranking.trendDown, { value: abs }) : t.ranking.trendFlat;
  return (
    <span title={label} aria-label={label}
      className={cn("inline-flex items-center gap-0.5 font-semibold tabular-nums",
        v > 0 ? "text-brand" : v < 0 ? "text-accent-ink" : "text-muted-foreground", className)}>
      <span aria-hidden>{v > 0 ? "▲" : v < 0 ? "▼" : "="}</span>
      {!compact || v !== 0 ? <span aria-hidden>{v === 0 ? "" : abs}</span> : null}
    </span>
  );
}
