import { getPublicCompany } from "@/lib/server/public-company";
import { bestPillar, hostOf, logBadge } from "@/lib/server/badge";
import type { PillarKey } from "@/lib/domain";

const PILLAR_ORDER: PillarKey[] = ["compensation", "balance", "leadership", "culture", "growth"];

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const T = {
  es: { votes: (n: number) => (n === 1 ? "1 voto" : `${n.toLocaleString("es-ES")} votos`), none: "Aún sin votos", cta: "¿Trabajas aquí? Valora", of5: "de 5",
    names: { compensation: "Retribución", balance: "Conciliación", leadership: "Liderazgo", culture: "Cultura", growth: "Proyección" } },
  en: { votes: (n: number) => (n === 1 ? "1 vote" : `${n.toLocaleString("en-GB")} votes`), none: "No votes yet", cta: "Work here? Rate it", of5: "out of 5",
    names: { compensation: "Pay", balance: "Work-life balance", leadership: "Leadership", culture: "Culture", growth: "Prospects" } },
} as const;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * Etiqueta Quintaval en SVG para insertar en cualquier web (ofertas, «trabaja con
 * nosotros», firma de correo). Inspirada en la etiqueta energética: cinco carriles,
 * uno por pilar, con su nombre completo. Solo se rellena el pilar en el que destaca la
 * empresa (con los votos mínimos de la Bolsa); el resto sigue siendo Give-to-Get.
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
  const strong = await bestPillar(slug);
  const sans = "Helvetica, Arial, sans-serif";
  const serif = "Georgia, 'Times New Roman', serif";
  const fmt1 = (v: number) => v.toLocaleString(lang === "es" ? "es-ES" : "en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  // Cinco carriles, uno por pilar, con su nombre dentro, al estilo de la etiqueta
  // energética. Solo se rellena el pilar en el que destaca la empresa; los demás
  // quedan vacíos (Give-to-Get).
  const TRACK_X = 18, TRACK_W = 188;
  const rows = PILLAR_ORDER.map((key, i) => {
    const y = 62 + i * 21;
    const on = strong?.pillar === key;
    const arrow = (width: number) => `M${TRACK_X} ${y} h${width} l8 8.5 l-8 8.5 h-${width} z`;
    const fill = on ? Math.max(70, (strong!.value / 5) * TRACK_W) : 0;
    return `<path d="${arrow(TRACK_W)}" fill="#1FB2AA" fill-opacity=".12" stroke="#1FB2AA" stroke-opacity=".35"/>
    ${on ? `<path d="${arrow(fill)}" fill="url(#qv)"/>
    <text x="${fill > TRACK_W - 34 ? TRACK_X + fill - 4 : TRACK_X + fill + 14}" y="${y + 12.5}" text-anchor="${fill > TRACK_W - 34 ? "end" : "start"}" font-family="${sans}" font-size="11" font-weight="700" fill="#F2EADB">${esc(fmt1(strong!.value))}</text>` : ""}
    <text x="${TRACK_X + 9}" y="${y + 12.5}" font-family="${sans}" font-size="11" font-weight="700" fill="#FF4FA3">${esc(t.names[key])}</text>`;
  }).join("");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="180" viewBox="0 0 360 180" role="img" aria-label="${esc(`Quintaval · ${c.name}${score ? ` · ${score} ${t.of5}` : ""}`)}">
  <defs><linearGradient id="qv" x1="0" x2="1"><stop offset="0" stop-color="#0B625D"/><stop offset="1" stop-color="#1FB2AA"/></linearGradient></defs>
  <rect width="360" height="180" rx="18" fill="#0F172A"/>
  <g transform="translate(18 14)">
    <circle cx="8" cy="8" r="6.5" fill="none" stroke="#1FB2AA" stroke-width="3"/>
    <path d="M12.6 12.6 L18 18" stroke="#FF4FA3" stroke-width="3.2" stroke-linecap="round"/>
    <text x="26" y="13" font-family="${serif}" font-size="15" fill="#F2EADB">Quintaval</text>
  </g>
  <text x="342" y="27" text-anchor="end" font-family="${sans}" font-size="11" fill="#F2EADB" fill-opacity=".7">${esc(score ? t.votes(c.votes) : t.none)}</text>
  <text x="18" y="50" font-family="${sans}" font-size="15" font-weight="700" fill="#F2EADB">${esc(cut(c.name, 34))}</text>
  ${rows}
  ${score
    ? `<text x="342" y="98" text-anchor="end" font-family="${serif}" font-size="54" font-weight="700" fill="#FF4FA3">${esc(score)}</text>
  <text x="342" y="124" text-anchor="end" font-family="${sans}" font-size="12" fill="#F2EADB" fill-opacity=".75">${esc(t.of5)}</text>`
    : `<text x="342" y="104" text-anchor="end" font-family="${serif}" font-size="40" fill="#F2EADB">—</text>`}
  <g transform="translate(222 138)">
    <rect width="120" height="28" rx="14" fill="#1FB2AA"/>
    <text x="60" y="18" text-anchor="middle" font-family="${sans}" font-size="9.5" font-weight="700" fill="#0F172A">${esc(t.cta)}</text>
  </g>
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
