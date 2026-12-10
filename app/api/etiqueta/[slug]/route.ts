import { getPublicCompany } from "@/lib/server/public-company";
import { hostOf, logBadge } from "@/lib/server/badge";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const T = {
  es: { votes: (n: number) => (n === 1 ? "1 voto" : `${n.toLocaleString("es-ES")} votos`), none: "Aún sin votos", cta: "¿Trabajas aquí? Valora", of5: "de 5",
    pillars: "Retribución · Conciliación · Liderazgo · Cultura · Proyección" },
  en: { votes: (n: number) => (n === 1 ? "1 vote" : `${n.toLocaleString("en-GB")} votes`), none: "No votes yet", cta: "Work here? Rate it", of5: "out of 5",
    pillars: "Pay · Work-life balance · Leadership · Culture · Prospects" },
} as const;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * Etiqueta Quintaval en SVG para insertar en cualquier web (ofertas, «trabaja con
 * nosotros», firma de correo). Inspirada en la etiqueta energética: escala de cinco
 * bandas de verde a rojo y la nota en el color de su banda. Solo datos públicos: nota
 * global y votos.
 * Los pilares con nota siguen siendo Give-to-Get. Cada carga cuenta como vista,
 * con el dominio de la web que la muestra (cabecera Referer) y nada más.
 */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const lang = new URL(req.url).searchParams.get("l") === "en" ? "en" : "es";
  const t = T[lang];
  const res = await getPublicCompany(slug);
  if (!res) return new Response("Not found", { status: 404 });
  const c = res.company;
  void logBadge(slug, "view", hostOf(req.headers.get("referer")));

  const score = c.overall == null ? null : c.overall.toLocaleString(lang === "es" ? "es-ES" : "en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  // Escala de la etiqueta energética: 5 bandas, de verde (5) a rojo (1).
  const BANDS = [
    { n: 5, color: "#00A651", w: 70 },
    { n: 4, color: "#8CC63F", w: 92 },
    { n: 3, color: "#FFD100", w: 114 },
    { n: 2, color: "#F7941D", w: 136 },
    { n: 1, color: "#ED1C24", w: 158 },
  ];
  const band = c.overall == null ? null : Math.min(5, Math.max(1, Math.round(c.overall)));
  const tone = BANDS.find((b) => b.n === band)?.color ?? "#F2EADB";
  const sans = "Helvetica, Arial, sans-serif";
  const serif = "Georgia, 'Times New Roman', serif";
  const rows = BANDS.map((b, i) => {
    const y = 70 + i * 19;
    const on = b.n === band;
    return `<g>
      <path d="M18 ${y} h${b.w} l8 8 l-8 8 h-${b.w} z" fill="${b.color}"/>
      <text x="26" y="${y + 12}" font-family="${sans}" font-size="11" font-weight="700" fill="${b.n === 5 || b.n === 1 ? "#FFFFFF" : "#0F172A"}">${b.n}</text>
      ${on ? `<path d="M${b.w + 32} ${y + 8} l12 -8 v16 z" fill="#F2EADB"/><path d="M${b.w + 44} ${y + 4} h14 v8 h-14 z" fill="#F2EADB"/>` : ""}
    </g>`;
  }).join("");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="200" viewBox="0 0 360 200" role="img" aria-label="${esc(`Quintaval · ${c.name}${score ? ` · ${score} ${t.of5}` : ""}`)}">
  <rect width="360" height="200" rx="18" fill="#0F172A"/>
  <g transform="translate(18 14)">
    <circle cx="8" cy="8" r="6.5" fill="none" stroke="#1FB2AA" stroke-width="3"/>
    <path d="M12.6 12.6 L18 18" stroke="#FF4FA3" stroke-width="3.2" stroke-linecap="round"/>
    <text x="26" y="13" font-family="${serif}" font-size="15" fill="#F2EADB">Quintaval</text>
  </g>
  <text x="342" y="27" text-anchor="end" font-family="${sans}" font-size="11" fill="#F2EADB" fill-opacity=".7">${esc(score ? t.votes(c.votes) : t.none)}</text>
  <text x="18" y="56" font-family="${sans}" font-size="15" font-weight="700" fill="#F2EADB">${esc(cut(c.name, 34))}</text>
  ${rows}
  ${score
    ? `<text x="342" y="118" text-anchor="end" font-family="${serif}" font-size="56" font-weight="700" fill="${tone}">${esc(score)}</text>
  <text x="342" y="142" text-anchor="end" font-family="${sans}" font-size="12" fill="#F2EADB" fill-opacity=".75">${esc(t.of5)}</text>`
    : `<text x="342" y="125" text-anchor="end" font-family="${serif}" font-size="40" fill="#F2EADB">—</text>`}
  <text x="342" y="166" text-anchor="end" font-family="${sans}" font-size="10.5" font-weight="700" fill="#1FB2AA">${esc(t.cta)} →</text>
  <line x1="18" y1="174" x2="342" y2="174" stroke="#F2EADB" stroke-opacity=".15"/>
  <text x="180" y="190" text-anchor="middle" font-family="${sans}" font-size="10" font-weight="700" fill="#FF4FA3">${esc(t.pillars)}</text>
</svg>`;
  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      // privado: así cada carga real pasa por aquí y se puede contar
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
