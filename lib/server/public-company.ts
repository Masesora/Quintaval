import "server-only";
import type { CompanyResult, LinkResult } from "@/lib/client/backend";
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
