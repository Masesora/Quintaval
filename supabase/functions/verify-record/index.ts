// Supabase Edge Function · verify-record  (Quintaval)
// Vida laboral leída EN EL DISPOSITIVO (pdf.js, sin IA). Aquí solo llegan el
// número de afiliación (para la huella), los CCC, las razones sociales y las
// fechas. El documento no sale del móvil. Desactivada salvo ENABLE_DOCUMENT_PROOF=true.
import postgres from "npm:postgres@3.4.5";
import { documentProofEnabled, sessionUser } from "../_shared/auth.ts";
import { issueTokens } from "../_shared/employments.ts";
import { fail, json, preflight } from "../_shared/http.ts";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 3 });
const YM = /^\d{4}-(0[1-9]|1[0-2])$/;

Deno.serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;
  if (req.method !== "POST") return fail(req, "bad_request", 405);
  if (!documentProofEnabled()) return fail(req, "proof_disabled", 403);

  const user = await sessionUser(req);
  if (!user) return fail(req, "unauthenticated", 401);
  const [{ attempts }] = await sql`
    insert into private.verification_attempts (user_id, attempts) values (${user.id}, 1)
    on conflict (user_id, day) do update set attempts = private.verification_attempts.attempts + 1
    returning attempts`;
  if (attempts > 10) return fail(req, "rate_limited", 429);

  const b = await req.json().catch(() => null);
  if (!b || b.country !== "ES" || typeof b.workerId !== "string" || !/^\d{10,12}$/.test(b.workerId)
      || !Array.isArray(b.employments) || b.employments.length === 0 || b.employments.length > 40) {
    return fail(req, "bad_request", 400);
  }
  const list = b.employments.filter((e: Record<string, unknown>) =>
    typeof e.employerName === "string" && e.employerName.length >= 2 && e.employerName.length <= 160
    && typeof e.ccc === "string" && /^\d{11}$/.test(e.ccc)
    && typeof e.start === "string" && YM.test(e.start) && (e.end === null || (typeof e.end === "string" && YM.test(e.end))))
    .map((e: { employerName: string; ccc: string; start: string; end: string | null }) =>
      ({ employerName: e.employerName, kind: "CCC", employerId: e.ccc, isic: null, start: e.start, end: e.end }));

  try {
    const employments = await issueTokens(sql, "ES", b.workerId, list, "official_record");
    if (employments.length === 0) return fail(req, "invalid_document", 422);
    await sql`select private.mark_contributor(${user.id})`;
    return json(req, { documentType: "ES_VIDA_LABORAL", country: "ES", employments, receipt: { bytesWiped: 0, stored: false } });
  } catch (err) {
    console.error("[verify-record]", (err as { code?: string }).code ?? "unknown");
    return fail(req, "internal", 500);
  }
});
