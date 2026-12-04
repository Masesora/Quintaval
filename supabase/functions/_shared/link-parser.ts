// GENERADO desde lib/link-parser.ts por scripts/sync-shared.sh. No editar aquí.
/**
 * Extrae de lo que alguien comparte (enlace, texto, título) las señales que
 * identifican a una empresa. Sin dependencias: se usa en Next.js y, copiado
 * tal cual por scripts/sync-shared.sh, en las Edge Functions de Deno.
 *
 * Reconoce: Google Maps, páginas de empresa de LinkedIn, ofertas de InfoJobs
 * e Indeed (solo el nombre de la empresa) y dominios de webs corporativas.
 */

export type LinkKind = "gmaps" | "linkedin" | "job" | "domain" | "text";

export interface LinkSignals {
  kind: LinkKind;
  /** Nombre de la empresa tal como aparece; null si no se puede deducir */
  name: string | null;
  /** Dominio corporativo normalizado (sin www) */
  domain: string | null;
  /** Identificador público de la página de empresa en LinkedIn */
  linkedin: string | null;
  /** Identificador estable de Google Maps (CID/FTID) o, si no lo hay, el enlace corto */
  gmaps: string | null;
  /** País deducido del dominio; null si no se sabe */
  country: string | null;
  /** Enlace corto de Maps que conviene expandir en el servidor antes de resolver */
  expandable: string | null;
}

const URL_RE = /https?:\/\/[^\s<>"']+/i;
const JOB_HOSTS = /(^|\.)(infojobs\.net|indeed\.[a-z.]+|jobtoday\.com|jooble\.org|tecnoempleo\.com|infoempleo\.com)$/;
const SUBDOMAIN_NOISE = new Set(["www", "m", "careers", "jobs", "empleo", "trabajo", "trabaja", "join", "talent", "work"]);
const TLD_COUNTRY: [RegExp, string][] = [
  [/\.es$/, "ES"], [/\.pt$/, "PT"], [/\.mx$/, "MX"], [/\.com\.mx$/, "MX"], [/\.de$/, "DE"],
  [/\.co\.uk$/, "GB"], [/\.uk$/, "GB"], [/\.com\.ar$/, "AR"], [/\.ar$/, "AR"], [/\.com\.co$/, "CO"], [/\.co$/, "CO"],
];

const clean = (s: string | null | undefined) =>
  (s ?? "").replace(/\s+/g, " ").replace(/^[\s"'«»“”·|•-]+|[\s"'«»“”·|•-]+$/g, "").trim() || null;

function firstUrl(...parts: (string | null | undefined)[]): URL | null {
  for (const p of parts) {
    const m = p?.match(URL_RE);
    if (!m) continue;
    try { return new URL(m[0].replace(/[),.;]+$/, "")); } catch { /* sigue */ }
  }
  return null;
}

/** Primera línea del texto que no es un enlace ni una dirección evidente. */
function nameFromText(text: string | null | undefined): string | null {
  for (const line of (text ?? "").split(/\r?\n/)) {
    const l = clean(line.replace(URL_RE, ""));
    if (!l || l.length < 2 || l.length > 120) continue;
    if (/^(c\/|calle|avda|avenida|plaza|paseo|carrer|ctra|carretera)\b/i.test(l)) continue;
    if (/^\d{5}\b/.test(l)) continue;
    return l;
  }
  return null;
}

export function normalizeDomain(host: string): string | null {
  const labels = host.toLowerCase().replace(/\.$/, "").split(".");
  while (labels.length > 2 && SUBDOMAIN_NOISE.has(labels[0]!)) labels.shift();
  const d = labels.join(".");
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d) ? d : null;
}

function countryOf(domain: string | null): string | null {
  if (!domain) return null;
  for (const [re, c] of TLD_COUNTRY) if (re.test(domain)) return c;
  return null;
}

function humanize(slug: string) {
  return decodeURIComponent(slug).replace(/[-_+]+/g, " ").replace(/\s+/g, " ").trim()
    .replace(/\b\p{L}/gu, (c) => c.toUpperCase());
}

/** Nombre de empresa en el título o texto de una oferta. */
function companyFromJob(title: string | null | undefined, text: string | null | undefined): string | null {
  const s = [title, text].filter(Boolean).join("\n");
  // Indeed: «Puesto - Empresa - Ciudad | Indeed.com»
  const indeed = s.match(/^[^\n|]+? - ([^\n|]+?) - [^\n|]+\|\s*Indeed/im);
  if (indeed) return clean(indeed[1]);
  // InfoJobs y otros: «Oferta de trabajo de Puesto en Empresa» / «Puesto en Empresa»
  const en = s.match(/\ben\s+([^\n|,]+?)(?:\s*[|,(]|\s+-\s+|$)/im);
  if (en) return clean(en[1]);
  return null;
}

export function parseShared(input: { url?: string | null; text?: string | null; title?: string | null }): LinkSignals {
  const u = firstUrl(input.url, input.text, input.title);
  const out: LinkSignals = { kind: "text", name: null, domain: null, linkedin: null, gmaps: null, country: null, expandable: null };

  // Sin enlace no hay señal verificable: un texto suelto nunca crea una ficha
  // (si no, cualquiera podría crear empresas con cualquier nombre).
  if (!u) return out;

  const host = u.hostname.toLowerCase();
  const path = decodeURIComponent(u.pathname);

  // Google Maps
  if (/(^|\.)maps\.app\.goo\.gl$/.test(host) || (host === "goo.gl" && path.startsWith("/maps"))
      || /(^|\.)google\.[a-z.]+$/.test(host) && path.startsWith("/maps") || /^maps\.google\./.test(host)) {
    out.kind = "gmaps";
    const ftid = (u.href.match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i) ?? u.href.match(/[?&]ftid=(0x[0-9a-f]+:0x[0-9a-f]+)/i))?.[1];
    const cid = u.searchParams.get("cid");
    out.gmaps = ftid ? ftid.toLowerCase() : cid ? `cid:${cid}` : null;
    if (!out.gmaps && /goo\.gl$/.test(host)) out.expandable = u.href;
    const place = path.match(/\/maps\/place\/([^/@]+)/)?.[1];
    out.name = nameFromText(input.text) ?? clean(input.title) ?? (place ? humanize(place) : null);
    out.country = "ES";
    return out;
  }

  // LinkedIn
  if (/(^|\.)linkedin\.com$/.test(host)) {
    const slug = path.match(/^\/company\/([^/?#]+)/)?.[1];
    if (slug) {
      out.kind = "linkedin";
      out.linkedin = slug.toLowerCase();
      out.name = clean(input.title?.replace(/\s*\|\s*LinkedIn.*$/i, "")) ?? humanize(slug);
      return out;
    }
    out.name = companyFromJob(input.title, input.text);
    out.kind = out.name ? "job" : "text";
    return out;
  }

  // Ofertas de empleo
  if (JOB_HOSTS.test(host)) {
    out.kind = "job";
    out.name = companyFromJob(input.title, input.text);
    out.country = countryOf(host) ?? "ES";
    return out;
  }

  // Web corporativa
  out.kind = "domain";
  out.domain = normalizeDomain(host);
  out.country = countryOf(out.domain);
  const titleName = clean(input.title?.split(/\s[|–—-]\s/)[0]);
  out.name = titleName ?? nameFromText(input.text) ?? (out.domain ? humanize(out.domain.split(".")[0]!) : null);
  return out;
}
