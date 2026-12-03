import { PILLARS, type PillarScores } from "@/lib/domain";
import { cn, scoreFill } from "@/lib/utils";

export function PillarBars({
  scores, labels, format = (v) => v.toFixed(1), compact = false,
}: {
  scores: PillarScores;
  labels: Record<keyof PillarScores, string>;
  format?: (v: number) => string;
  compact?: boolean;
}) {
  return (
    <ul className={cn("grid gap-1.5", compact && "grid-cols-5 gap-1")}>
      {PILLARS.map((p) => {
        const v = scores[p.key];
        const pct = Math.max(4, ((v - 1) / 4) * 100);
        return compact ? (
          <li key={p.key} title={`${labels[p.key]}: ${format(v)}`} className="h-1.5 overflow-hidden rounded-full bg-track">
            <span className={cn("block h-full rounded-full", scoreFill(v))} style={{ width: `${pct}%` }} />
          </li>
        ) : (
          <li key={p.key} className="grid grid-cols-[7.5rem_1fr_2rem] items-center gap-2 text-xs">
            <span className="text-muted-foreground">{labels[p.key]}</span>
            <span className="h-1.5 overflow-hidden rounded-full bg-track">
              <span className={cn("block h-full rounded-full transition-[width] duration-700", scoreFill(v))} style={{ width: `${pct}%` }} />
            </span>
            <span className="text-right font-medium tabular-nums text-ink">{format(v)}</span>
          </li>
        );
      })}
    </ul>
  );
}
