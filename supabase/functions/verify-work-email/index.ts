// Supabase Edge Function · verify-work-email  (Quintaval)
// La persona ha entrado con un código enviado a su email (Supabase Auth,
// signInWithOtp + verifyOtp). Dos usos:
//   - purpose "work": si el dominio es un dominio verificado de la empresa, token con prueba 'work_email'.
//   - purpose "account": cualquier email; token 'none' (voto sin prueba, pesa 0,1).
//     Huella email + empresa: un voto por email y empresa.
// El email no se guarda unido al voto: solo su huella HMAC, en otra tabla.
import postgres from "npm:postgres@3.4.5";
import { accountHash, signToken, toHex, workEmailHash } from "../_shared/crypto.ts";
import { sessionUser } from "../_shared/auth.ts";
import { fail, json, preflight } from "../_shared/http.ts";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 3 });

Deno.serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;
  if (req.method !== "POST") return fail(req, "bad_request", 405);

  const user = await sessionUser(req);
  if (!user?.email) return fail(req, "unauthenticated", 401);
  const body = await req.json().catch(() => null);
  const slug = typeof body?.slug === "string" ? body.slug.slice(0, 160) : "";
  const account = body?.purpose === "account";

  try {
    const [c] = await sql`select id, private.company_email_domains(id) as domains from app.companies where slug = ${slug}`;
    if (!c) return fail(req, "not_found", 404);
    const email = user.email.trim().toLowerCase();
    const domain = email.split("@")[1] ?? "";
    if (!account && !(c.domains as string[]).includes(domain)) return fail(req, "wrong_domain", 403);

    const pepper = Deno.env.get("VERIFY_PEPPER")!;
    const hash = account ? await accountHash(pepper, email, c.id) : await workEmailHash(pepper, email, domain);
    const [{ used }] = await sql`select exists(select 1 from private.verified_hashes where hash = ${hash}) as used`;
    // Give-to-Get: cualquier prueba válida desbloquea el desglose 12 meses
    await sql`select private.mark_contributor(${user.id})`;
    return json(req, {
      alreadyRated: used,
      voteToken: used ? null : await signToken(Deno.env.get("VOTE_TOKEN_SECRET")!, { h: toHex(hash), c: c.id, t: null, y: null, p: account ? "none" : "work_email" }),
    });
  } catch (err) {
    console.error("[verify-work-email]", (err as { code?: string }).code ?? "unknown");
    return fail(req, "internal", 500);
  }
});
