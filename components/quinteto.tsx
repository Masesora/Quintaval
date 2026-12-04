"use client";

import { PILLARS, type PillarScores } from "@/lib/domain";
import { cn } from "@/lib/utils";

/**
 * El quinteto: la firma visual de cada empresa. Cinco barras, una por aspecto,
 * de 1 a 5. Sustituye a las estrellas y al radar.
 *
 * Sin `scores` (Give-to-Get: quien no ha valorado no ve los pilares) se dibuja
 * el quinteto oculto: cinco barras rayadas a la altura de la nota global, que
 * no revelan ningún aspecto.
 */
export function Quinteto({
  scores, overall, color = "currentColor", lowColor = "#FF4FA3", gap = 4, animate = true, delay = 0,
  className, label,
}: {
  scores?: PillarScores | null;
  overall?: number | null;
  color?: string;
  lowColor?: string;
  gap?: number;
  animate?: boolean;
  delay?: number;
  className?: string;
  label?: string;
}) {
  const values = PILLARS.map((p) => (scores ? scores[p.key] : overall ?? 0));
  return (
    <span role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}
      className={cn("flex h-full items-end", className)} style={{ gap, color }}>
      {values.map((v, i) => (
        <span key={i}
          className={cn("min-w-0 flex-1", animate && "qv-grow", !scores && "qv-hatch")}
          style={{
            height: `${Math.max(6, (v / 5) * 100)}%`,
            backgroundColor: scores ? (v < 3 ? lowColor : color) : undefined,
            animationDelay: animate ? `${delay + i * 0.07}s` : undefined,
          }} />
      ))}
    </span>
  );
}
