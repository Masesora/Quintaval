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
 * nosotros», firma de correo). Muestra solo datos públicos: nota global y votos.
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
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="150" viewBox="0 0 360 150" role="img" aria-label="${esc(`Quintaval · ${c.name}${score ? ` · ${score} ${t.of5}` : ""}`)}">
  <rect width="360" height="150" rx="18" fill="#0F172A"/>
  <g transform="translate(18 16)">
    <circle cx="8" cy="8" r="6.5" fill="none" stroke="#1FB2AA" stroke-width="3"/>
    <path d="M12.6 12.6 L18 18" stroke="#FF4FA3" stroke-width="3.2" stroke-linecap="round"/>
    <text x="26" y="13" font-family="Georgia, 'Times New Roman', serif" font-size="15" fill="#F2EADB">Quintaval</text>
  </g>
  <text x="342" y="29" text-anchor="end" font-family="Helvetica, Arial, sans-serif" font-size="11" fill="#F2EADB" fill-opacity=".65">${esc(score ? t.votes(c.votes) : t.none)}</text>
  <text x="18" y="62" font-family="Helvetica, Arial, sans-serif" font-size="15" font-weight="700" fill="#F2EADB">${esc(cut(c.name, 34))}</text>
  ${score
    ? `<text x="18" y="104" font-family="Georgia, 'Times New Roman', serif" font-size="44" fill="#F2EADB">${esc(score)}</text>
  <text x="${18 + score.length * 24}" y="104" font-family="Helvetica, Arial, sans-serif" font-size="13" fill="#F2EADB" fill-opacity=".75">${esc(t.of5)}</text>`
    : `<text x="18" y="96" font-family="Georgia, 'Times New Roman', serif" font-size="24" fill="#F2EADB">—</text>`}
  <text x="18" y="124" font-family="Helvetica, Arial, sans-serif" font-size="9.5" fill="#1FB2AA">${esc(t.pillars)}</text>
  <g transform="translate(196 80)">
    <rect width="146" height="30" rx="15" fill="#FF4FA3"/>
    <text x="73" y="19.5" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="10" font-weight="700" fill="#0F172A">${esc(cut(t.cta, 30))}</text>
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
