import { PILLARS, type PillarScores } from "@/lib/domain";

/** Radar SVG sin dependencias. Escala 1–5. Etiquetas inyectadas (i18n). */
export function RadarChart({
  scores, compare = null, labels, format = (v) => v.toFixed(1), size = 220, blurred = false,
}: {
  scores: PillarScores;
  /** Segunda serie (Versus): rosa con trazo discontinuo, distinguible también sin color */
  compare?: PillarScores | null;
  labels: Record<keyof PillarScores, string>;
  format?: (v: number) => string;
  size?: number;
  /** Radar de ejemplo difuminado (Give-to-Get): sin valores reales */
  blurred?: boolean;
}) {
  const showValues = !compare && !blurred;
  const pad = 46;
  const side = 72; // margen lateral extra para etiquetas largas ("Conciliación", "Work-life balance")
  const c = size / 2;
  const r = c - pad;
  const n = PILLARS.length;
  const angle = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const pt = (i: number, v: number) => {
    const k = ((v - 1) / 4) * r;
    return [c + k * Math.cos(angle(i)), c + k * Math.sin(angle(i))] as const;
  };

  return (
    <svg viewBox={`${-side} 0 ${size + side * 2} ${size}`} className="h-auto w-full max-w-[340px]" role="img"
      aria-label={blurred ? undefined : PILLARS.map((p) => `${labels[p.key]} ${format(scores[p.key])}`).join(", ")} aria-hidden={blurred || undefined}>
      {[1, 2, 3, 4, 5].map((lvl) => (
        <polygon key={lvl} points={PILLARS.map((_, i) => pt(i, lvl).join(",")).join(" ")}
          fill="none" stroke="#E4E4DC" strokeWidth={lvl === 5 ? 1.2 : 0.8} />
      ))}
      {PILLARS.map((_, i) => {
        const [x, y] = pt(i, 5);
        return <line key={i} x1={c} y1={c} x2={x} y2={y} stroke="#E4E4DC" strokeWidth={0.8} />;
      })}
      <g style={blurred ? { filter: "blur(5px)" } : undefined}>
      {compare && (
        <polygon points={PILLARS.map((p, i) => pt(i, compare[p.key]).join(",")).join(" ")}
          fill="rgba(255,79,163,.10)" stroke="#FF4FA3" strokeWidth={1.8} strokeDasharray="5 4" strokeLinejoin="round" />
      )}
      <polygon points={PILLARS.map((p, i) => pt(i, scores[p.key]).join(",")).join(" ")}
        fill="rgba(31,178,170,.18)" stroke="#0B625D" strokeWidth={1.8} strokeLinejoin="round" />
      {PILLARS.map((p, i) => {
        const [x, y] = pt(i, scores[p.key]);
        return <circle key={p.key} cx={x} cy={y} r={2.8} fill={!compare && scores[p.key] < 2.8 ? "#FF4FA3" : "#0B625D"} />;
      })}
      </g>
      {PILLARS.map((p, i) => {
        const [x, y] = pt(i, 5.95);
        const anchor = Math.abs(x - c) < 4 ? "middle" : x > c ? "start" : "end";
        return (
          <text key={p.key} x={x} y={y} textAnchor={anchor} dominantBaseline="middle" fill="#5F665C" style={{ fontSize: 10 }}>
            {labels[p.key]}
            {showValues && <tspan fill="#0F172A" style={{ fontWeight: 600 }}> {format(scores[p.key])}</tspan>}
          </text>
        );
      })}
    </svg>
  );
}
