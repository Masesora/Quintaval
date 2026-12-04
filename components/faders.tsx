"use client";

import { useRef, useState } from "react";
import { PILLARS, type PillarKey } from "@/lib/domain";
import { cn, fmtScore } from "@/lib/utils";
import { useI18n } from "@/components/i18n-provider";

type Scores = Record<PillarKey, number | null>;
const snap = (x: number) => Math.min(5, Math.max(1, Math.round(x * 2) / 2));

/**
 * Votar arrastrando: cinco barras verticales que se suben con el pulgar.
 * Mientras se arrastra, la barra sigue al dedo; al soltar, rebota y encaja en
 * el medio punto más cercano. Cada cambio de medio punto vibra (si el móvil
 * lo permite). Accesible: cada barra es un slider con flechas arriba/abajo.
 */
export function Faders({ value, onChange }: { value: Scores; onChange: (v: Scores) => void }) {
  const { t, locale } = useI18n();
  const [drag, setDrag] = useState<{ key: PillarKey; raw: number } | null>(null);
  const rect = useRef<DOMRect | null>(null);

  const fromY = (y: number) => {
    const r = rect.current!;
    return Math.min(5, Math.max(1, (1 - (y - r.top) / r.height) * 5));
  };
  const set = (key: PillarKey, raw: number) => {
    const prev = value[key];
    const next = snap(raw);
    if (prev !== next && typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(6);
    if (prev !== next) onChange({ ...value, [key]: next });
  };

  const filled = PILLARS.map((p) => value[p.key]).filter((v): v is number => v != null);
  const avg = filled.length ? filled.reduce((a, b) => a + b, 0) / filled.length : null;

  return (
    <div className="select-none">
      <div className="flex items-end justify-between">
        <p className="max-w-[60%] text-xs text-muted-foreground">{t.flow.rate.hint}</p>
        <div className="text-right">
          <span className="block text-[10.5px] font-bold tracking-[0.14em] text-muted-foreground">{t.flow.rate.yourScore}</span>
          <span className={cn("font-serif text-6xl font-light leading-[0.85] tracking-tighter tabular-nums", avg != null && avg < 3 ? "text-accent-ink" : "text-ink")}>
            {avg == null ? "–" : fmtScore(avg, locale)}
          </span>
        </div>
      </div>
      <div className="mt-4 grid h-[300px] grid-cols-5 gap-2.5">
        {PILLARS.map((p) => {
          const v = value[p.key];
          const shown = drag?.key === p.key ? drag.raw : v;
          const low = v != null && v < 3;
          return (
            <div key={p.key} className="flex min-h-0 flex-col">
              <span className={cn("text-center font-serif text-2xl leading-none", v == null ? "text-muted-foreground" : low ? "text-accent-ink" : "text-ink")}>
                {v == null ? "–" : fmtScore(v, locale)}
              </span>
              <div role="slider" tabIndex={0} aria-label={t.pillars[p.key].label} aria-valuemin={1} aria-valuemax={5}
                aria-valuenow={v ?? undefined} aria-valuetext={v == null ? t.flow.rate.unrated : f2(v, locale)}
                title={t.pillars[p.key].hint}
                className="relative mt-2 flex-1 cursor-ns-resize touch-none overflow-hidden rounded-md bg-track"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  rect.current = e.currentTarget.getBoundingClientRect();
                  const raw = fromY(e.clientY);
                  setDrag({ key: p.key, raw });
                  set(p.key, raw);
                }}
                onPointerMove={(e) => {
                  if (drag?.key !== p.key) return;
                  const raw = fromY(e.clientY);
                  setDrag({ key: p.key, raw });
                  set(p.key, raw);
                }}
                onPointerUp={() => setDrag(null)}
                onPointerCancel={() => setDrag(null)}
                onKeyDown={(e) => {
                  const d = e.key === "ArrowUp" || e.key === "ArrowRight" ? 0.5 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -0.5 : 0;
                  if (!d) return;
                  e.preventDefault();
                  onChange({ ...value, [p.key]: snap((v ?? 3) + d) });
                }}>
                {shown != null && (
                  <div className={cn("absolute inset-x-0 bottom-0 rounded-t-md", drag?.key === p.key ? "" : "qv-spring", low ? "bg-accent" : "bg-brand-vivid")}
                    style={{ height: `${(shown / 5) * 100}%` }}>
                    <span className="absolute left-1/2 top-2 h-1.5 w-8 -translate-x-1/2 rounded-full bg-white/80" aria-hidden />
                  </div>
                )}
              </div>
              <span className="mt-2 truncate text-center text-[10.5px] font-bold tracking-wide text-ink-soft">{t.pillars[p.key].label}</span>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-center text-[11px] text-muted-foreground">{t.flow.rate.keys}</p>
    </div>
  );
}

const f2 = (v: number, locale: string) => `${fmtScore(v, locale)} / 5`;
