// Supabase Edge Function · resolve-link  (Quintaval)
// Recibe lo que alguien comparte (enlace de Maps, LinkedIn, oferta o web) y
// devuelve la ficha de la empresa, creándola si no existe. Nunca crea fichas
// de personas físicas. Pública (sin sesión), con límite por IP.
import postgres from "npm:postgres@3.4.5";
import { parseShared } from "../_shared/link-parser.ts";
import { ipLimited } from "../_shared/auth.ts";
import { fail, json, preflight } from "../_shared/http.ts";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 3 });

/** Los enlaces cortos de Maps no llevan el identificador del sitio: se sigue la redirección. */
async function expand(url: string): Promise<string | null> {
  try {
    const u = new URL(url);
    if (!/(^|\.)goo\.gl$/.test(u.hostname)) return null;
    const res = await fetch(url, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(3000) });
    return res.headers.get("location");
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;
  if (req.method !== "POST") return fail(req, "bad_request", 405);
  if (ipLimited(req, "link", 60, 3_600_000)) return fail(req, "rate_limited", 429);

  const body = await req.json().catch(() => null);
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : null);
  const input = { url: str(body?.url, 2048), text: str(body?.text, 4000), title: str(body?.title, 500) };
  let s = parseShared(input);
  const short = s.expandable;
  if (short) {
    const long = await expand(short);
    if (long) s = { ...parseShared({ url: long, text: input.text, title: input.title }), name: s.name ?? null };
    if (!s.gmaps) s.gmaps = `short:${short.split("/").pop()}`;
  }

  try {
    const [r] = await sql`select company_id, status from private.resolve_company_from_link(
      ${s.country ?? "ES"}, ${s.name}, ${s.domain}, ${s.linkedin}, ${s.gmaps})`;
    if (!r?.company_id) return json(req, { status: r?.status ?? "invalid", company: null });
    const [company] = await sql`select * from app.public_companies where id = ${r.company_id}`;
    return json(req, { status: r.status, company });
  } catch (err) {
    console.error("[resolve-link]", (err as { code?: string }).code ?? "unknown");
    return fail(req, "internal", 500);
  }
});
