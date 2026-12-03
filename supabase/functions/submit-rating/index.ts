// Supabase Edge Function · submit-rating  (Quintaval)
// NO lee la identidad del usuario: el voto entra en private.ratings sin user_id
// y el hash en otra tabla, en una única transacción.
//   - Con prueba:   { voteToken, scores, tenure? }
//   - Sin prueba:   { slug, upgradeToken, scores, tenure? }  → se guarda, no cuenta
//   - Mejora:       { voteToken, upgradeToken, scores }     → el voto sin prueba pasa a contar
import postgres from "npm:postgres@3.4.5";
import { sha256, verifyToken } from "../_shared/crypto.ts";
import { ipLimited } from "../_shared/auth.ts";
import { fail, json, preflight } from "../_shared/http.ts";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 3 });
const KEYS = ["compensation", "balance", "leadership", "culture", "growth"] as const;
const TENURES = new Set(["lt1", "1to3", "3to5", "gt5"]);
const PROOFS = new Set(["work_email", "official_record", "employer_document"]);
const valid = (n: unknown) => typeof n === "number" && n >= 1 && n <= 5 && n * 2 === Math.round(n * 2);

type Token = { h: string; c: string; t: string | null; y: number | null; p?: string };

Deno.serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;
  if (req.method !== "POST") return fail(req, "bad_request", 405);

  const b = await req.json().catch(() => null);
  if (!b || !b.scores || !KEYS.every((k) => valid(b.scores[k]))) return fail(req, "bad_request", 400);
  const s = b.scores;
  const upgrade = typeof b.upgradeToken === "string" && /^[A-Za-z0-9_-]{32,64}$/.test(b.upgradeToken) ? b.upgradeToken : null;
  const bodyTenure = typeof b.tenure === "string" && TENURES.has(b.tenure) ? b.tenure : null;

  try {
    let companyId: string;
    let counted = true;
    let upgraded = false;

    if (typeof b.voteToken !== "string") {
      // Sin prueba: se guarda y no cuenta hasta que llegue la prueba
      if (!upgrade || typeof b.slug !== "string") return fail(req, "bad_request", 400);
      if (ipLimited(req, "none", 5, 86_400_000)) return fail(req, "rate_limited", 429);
      const [c] = await sql`select id from app.companies where slug = ${b.slug.slice(0, 160)}`;
      if (!c) return fail(req, "not_found", 404);
      companyId = c.id;
      counted = false;
      await sql`select private.submit_rating(null, ${companyId}::uuid,
        ${s.compensation}, ${s.balance}, ${s.leadership}, ${s.culture}, ${s.growth},
        ${bodyTenure ?? "lt1"}, null::smallint, 'none', ${await sha256(upgrade)})`;
    } else {
      const t = await verifyToken<Token>(Deno.env.get("VOTE_TOKEN_SECRET")!, b.voteToken);
      if (!t || !/^[a-f0-9]{64}$/.test(t.h)) return fail(req, "invalid_token", 401);
      const proof = t.p && PROOFS.has(t.p) ? t.p : "official_record";
      companyId = t.c;
      if (upgrade) {
        const [{ ok }] = await sql`select private.upgrade_rating(${await sha256(upgrade)}, ${companyId}::uuid, decode(${t.h}, 'hex'), ${proof}) as ok`;
        upgraded = ok;
      }
      if (!upgraded) {
        await sql`select private.submit_rating(decode(${t.h}, 'hex'), ${companyId}::uuid,
          ${s.compensation}, ${s.balance}, ${s.leadership}, ${s.culture}, ${s.growth},
          ${t.t ?? bodyTenure ?? "lt1"}, ${t.y}::smallint, ${proof}, null)`;
      }
    }
    const [company] = await sql`select * from app.public_companies where id = ${companyId}`;
    const [rank] = await sql`select global::int, country::int from app.company_rank(${companyId})`;
    return json(req, { company, rank: rank ?? null, counted, upgraded }, 201);
  } catch (err) {
    if ((err as { code?: string }).code === "23505") return fail(req, "duplicate_vote", 409);
    console.error("[submit-rating]", (err as { code?: string }).code ?? "unknown");
    return fail(req, "internal", 500);
  }
});
