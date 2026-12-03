"use client";

import { useId } from "react";
import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

/** Estrellas de solo lectura con relleno fraccional exacto (esmeralda de marca). */
export function Stars({ value, size = 14, label, className }: { value: number | null; size?: number; label: string; className?: string }) {
  const v = value ?? 0;
  return (
    <span className={cn("inline-flex items-center gap-px", className)} role="img" aria-label={label}>
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(1, v - i));
        return (
          <span key={i} className="relative inline-block" style={{ width: size, height: size }} aria-hidden>
            <Star className="absolute inset-0 text-track" style={{ width: size, height: size }} fill="currentColor" strokeWidth={0} />
            <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
              <Star className="text-brand" style={{ width: size, height: size }} fill="currentColor" strokeWidth={0} />
            </span>
          </span>
        );
      })}
    </span>
  );
}

/**
 * Entrada de 1.0 a 5.0 en pasos de 0.5.
 * Táctil: mitad izquierda de una estrella = x.5. Teclado: flechas, Home/End.
 */
export function StarInput({
  value, onChange, label, hint, valueText, display,
}: {
  value: number | null;
  onChange: (v: number) => void;
  label: string;
  hint?: string;
  valueText: string;
  display: string;
}) {
  const id = useId();
  const v = value ?? 0;

  const pick = (i: number, e: React.PointerEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const half = e.clientX - rect.left < rect.width / 2;
    onChange(Math.max(1, i + (half ? 0.5 : 1)));
  };

  const onKey = (e: React.KeyboardEvent) => {
    const map: Record<string, number> = { ArrowRight: 0.5, ArrowUp: 0.5, ArrowLeft: -0.5, ArrowDown: -0.5 };
    if (e.key in map) {
      e.preventDefault();
      onChange(Math.min(5, Math.max(1, (value ?? 3) + map[e.key]!)));
    } else if (e.key === "Home") { e.preventDefault(); onChange(1); }
    else if (e.key === "End") { e.preventDefault(); onChange(5); }
  };

  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <div id={id} className="text-sm font-medium text-ink">{label}</div>
        {hint && <div className="truncate text-xs text-muted-foreground">{hint}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <div role="slider" tabIndex={0} aria-labelledby={id} aria-valuemin={1} aria-valuemax={5}
          aria-valuenow={value ?? undefined} aria-valuetext={valueText} onKeyDown={onKey} className="flex rounded-md">
          {[0, 1, 2, 3, 4].map((i) => {
            const fill = Math.max(0, Math.min(1, v - i));
            return (
              <button key={i} type="button" tabIndex={-1} onPointerUp={(e) => pick(i, e)}
                className="relative h-9 w-8 touch-manipulation" aria-hidden>
                <Star className="absolute left-1 top-1.5 h-6 w-6 text-track" fill="currentColor" strokeWidth={0} />
                <span className="absolute left-1 top-1.5 h-6 overflow-hidden" style={{ width: `${fill * 24}px` }}>
                  <Star className="h-6 w-6 text-brand" fill="currentColor" strokeWidth={0} />
                </span>
              </button>
            );
          })}
        </div>
        <span className="w-7 text-right text-sm tabular-nums text-muted-foreground">{display}</span>
      </div>
    </div>
  );
}
