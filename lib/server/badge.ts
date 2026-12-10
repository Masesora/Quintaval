import "server-only";
import type { PillarKey } from "@/lib/domain";
import { store } from "@/lib/server/store";

export type BadgeKind = "view" | "click" | "vote";

const SUPA_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPA_ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** Contadores en memoria para el modo demo (se pierden al reiniciar). */
const demo = new Map<string, number>();

/** Dominio de origen normalizado, sin ruta ni parámetros. Nada más. */
export function hostOf(value: string | null | undefined): string {
  if (!value) return "directo";
  try {
    const h = new URL(value.includes("://") ? value : `https://${value}`).hostname.toLowerCase();
    return /^[a-z0-9.-]{1,253}$/.test(h) ? h.replace(/^www\./, "") : "directo";
  } catch {
    return "directo";
  }
}

/** Registra un evento de la etiqueta. Nunca falla ni bloquea la respuesta. */
export async function logBadge(slug: string, kind: BadgeKind, host: string): Promise<void> {
  if (!SUPA_URL || !SUPA_ANON) {
    const k = `${slug}|${kind}|${host}`;
    demo.set(k, (demo.get(k) ?? 0) + 1);
    return;
  }
  try {
    await fetch(`${SUPA_URL}/rest/v1/rpc/log_badge_event`, {
      method: "POST",
      headers: {
        apikey: SUPA_ANON,
        Authorization: `Bearer ${SUPA_ANON}`,
        "Content-Type": "application/json",
        "Content-Profile": "app",
      },
      body: JSON.stringify({ p_slug: slug, p_kind: kind, p_host: host }),
      cache: "no-store",
    });
  } catch {
    /* la medición nunca rompe la etiqueta */
  }
}

/** Pilar en el que destaca la empresa (o null si no llega a los votos de la Bolsa). */
export async function bestPillar(slug: string): Promise<{ pillar: PillarKey; value: number } | null> {
  if (!SUPA_URL || !SUPA_ANON) return store.bestPillar(slug);
  try {
    const res = await fetch(`${SUPA_URL}/rest/v1/rpc/company_best_pillar`, {
      method: "POST",
      headers: {
        apikey: SUPA_ANON, Authorization: `Bearer ${SUPA_ANON}`,
        "Content-Type": "application/json", "Content-Profile": "app", "Accept-Profile": "app",
      },
      body: JSON.stringify({ p_slug: slug }),
      next: { revalidate: 300 },
    });
    if (!res.ok) return null;
    const row = ((await res.json()) as { pillar: PillarKey; value: number }[])[0];
    return row ? { pillar: row.pillar, value: Number(row.value) } : null;
  } catch {
    return null;
  }
}
