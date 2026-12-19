import "server-only";
import type { CompanyResult, LinkResult } from "@/lib/client/backend";
import type { PillarChampion, PublicCompany } from "@/lib/domain";
import { mapCompany, type CompanyRow } from "@/lib/map-company";
import { parseShared } from "@/lib/link-parser";
import { store } from "@/lib/server/store";

const SUPA_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPA_ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

async function rpc<T>(fn: string, body: Record<string, unknown>, revalidate = 60): Promise<T | null> {
  const res = await fetch(`${SUPA_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      apikey: SUPA_ANON!,
      Authorization: `Bearer ${SUPA_ANON}`,
      "Content-Type": "application/json",
      "Content-Profile": "app",
      "Accept-Profile": "app",
    },
    body: JSON.stringify(body),
    next: { revalidate },
  });
  return res.ok ? ((await res.json()) as T) : null;
}

/**
 * Ficha pública para renderizar en el servidor (SEO, Open Graph, datos
 * estructurados). Nunca incluye pilares: eso es Give-to-Get, en el cliente.
 */
export async function getPublicCompany(slug: string): Promise<CompanyResult | null> {
  if (!SUPA_URL || !SUPA_ANON) {
    const company = store.getBySlug(slug);
    if (!company) return null;
    return { company, rank: store.rankOf(company.id), acceptsWorkEmail: store.emailDomains(company.id).length > 0 };
  }
  try {
    const rows = await rpc<CompanyRow[]>("get_company_public", { p_slug: slug });
    const row = rows?.[0];
    if (!row) return null;
    const [rank, accepts] = await Promise.all([
      rpc<{ global: number; country: number }[]>("company_rank", { p_company_id: row.id }),
      rpc<boolean>("company_accepts_work_email", { p_slug: slug }),
    ]);
    const r = rank?.[0];
    return {
      company: mapCompany(row),
      rank: r ? { global: Number(r.global), country: Number(r.country) } : null,
      acceptsWorkEmail: Boolean(accepts),
    };
  } catch {
    return null;
  }
}

/** Lo compartido con Quintaval (menú Compartir) → ficha. Se resuelve en el servidor. */
export async function resolveShared(input: { url?: string | null; text?: string | null; title?: string | null }): Promise<LinkResult> {
  if (!SUPA_URL || !SUPA_ANON) return store.resolveLink(parseShared(input));
  try {
    const res = await fetch(`${SUPA_URL}/functions/v1/resolve-link`, {
      method: "POST",
      headers: { Authorization: `Bearer ${SUPA_ANON}`, apikey: SUPA_ANON, "Content-Type": "application/json" },
      body: JSON.stringify(input),
      cache: "no-store",
    });
    if (!res.ok) return { status: "invalid", company: null };
    const data = (await res.json()) as { status: LinkResult["status"]; company: CompanyRow | null };
    return { status: data.status, company: data.company ? mapCompany(data.company) : null };
  } catch {
    return { status: "invalid", company: null };
  }
}

export interface HomeData {
  ranking: { items: PublicCompany[]; candidates: PublicCompany[]; stats: { companies: number; votes: number } | null };
  champions: PillarChampion[];
}

/** Portada en el servidor: Bolsa, candidatas y Mejor posicionadas en el HTML (SEO). */
export async function getHomeData(): Promise<HomeData | null> {
  if (!SUPA_URL || !SUPA_ANON) {
    return {
      ranking: { items: store.ranking({ order: "best", limit: 10 }), candidates: store.unlockCandidates(undefined, 6), stats: store.stats() },
      champions: store.champions(),
    };
  }
  try {
    const [items, candidates, stats, champions] = await Promise.all([
      rpc<CompanyRow[]>("get_ranking", { p_country: null, p_sector: null, p_order: "best", p_limit: 10, p_offset: 0 }),
      rpc<CompanyRow[]>("get_unlock_candidates", { p_country: null, p_limit: 6 }),
      rpc<{ companies: number; votes: number }[]>("get_stats", {}),
      rpc<PillarChampion[]>("get_pillar_champions", { p_country: null }),
    ]);
    const st = stats?.[0];
    return {
      ranking: {
        items: (items ?? []).map(mapCompany),
        candidates: (candidates ?? []).map(mapCompany),
        stats: st ? { companies: Number(st.companies), votes: Number(st.votes) } : null,
      },
      champions: champions ?? [],
    };
  } catch {
    return null;
  }
}

/** «Otras empresas de [sector] en [país]»: enlaces internos desde la ficha. */
export async function getRelated(c: PublicCompany, limit = 6): Promise<PublicCompany[]> {
  if (!SUPA_URL || !SUPA_ANON) {
    return store.ranking({ country: c.country, sector: c.sector, order: "best", limit: limit + 1 })
      .filter((x) => x.id !== c.id).slice(0, limit);
  }
  try {
    const rows = await rpc<CompanyRow[]>("get_ranking", { p_country: c.country, p_sector: c.sector, p_order: "best", p_limit: limit + 1, p_offset: 0 }, 3600);
    return (rows ?? []).map(mapCompany).filter((x) => x.id !== c.id).slice(0, limit);
  } catch {
    return [];
  }
}

/** Fichas indexables para sitemap.xml: todo el directorio y las provisionales con algún voto. */
export async function getSitemapCompanies(): Promise<{ slug: string; updatedAt: string }[]> {
  if (!SUPA_URL || !SUPA_ANON) return store.sitemap(25000);
  try {
    const rows = await rpc<{ slug: string; updated_at: string }[]>("get_sitemap_companies", { p_offset: 0, p_limit: 25000 }, 3600);
    return (rows ?? []).map((r) => ({ slug: r.slug, updatedAt: r.updated_at }));
  } catch {
    return [];
  }
}
