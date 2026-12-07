import { z } from "zod";
import { NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { accountHash, signVoteToken, workEmailHash } from "@/lib/server/crypto";
import { apiError, demoDisabled, noStore } from "@/lib/server/http";
import { clientKey, rateLimit } from "@/lib/server/rate-limit";
import { store } from "@/lib/server/store";
import { setContributor } from "@/lib/server/vote";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** work = prueba por email del trabajo; account = voto sin prueba con cualquier email verificado */
const Purpose = z.enum(["work", "account"]).default("work");
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("send"), slug: z.string().max(160), email: z.string().email().max(254), purpose: Purpose }).strict(),
  z.object({ action: z.literal("verify"), slug: z.string().max(160), email: z.string().email().max(254), code: z.string().regex(/^\d{6}$/), purpose: Purpose }).strict(),
]);

/** Códigos pendientes del MODO DEMO. En producción el código lo envía y comprueba Supabase Auth. */
const pending = new Map<string, { code: string; exp: number; tries: number }>();

/**
 * Código por email (modo demo). Dos usos:
 *   - work: prueba por email corporativo; el dominio tiene que ser de la empresa.
 *   - account: voto sin prueba; vale cualquier email, pero solo un voto por email y empresa.
 * El email no se guarda: solo su huella HMAC, separada del voto.
 */
export async function POST(req: Request) {
  const off = demoDisabled();
  if (off) return off;
  const rl = rateLimit(`wemail:${clientKey(req)}`, 20, 60 * 60_000);
  if (!rl.ok) return apiError("rate_limited", "Demasiados intentos", { "Retry-After": String(rl.retryAfterS) });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError("bad_request", "Datos no válidos");
  const b = parsed.data;
  const id = store.idBySlug(b.slug);
  if (!id) return apiError("not_found", "Empresa no encontrada");
  const email = b.email.trim().toLowerCase();
  const domain = email.split("@")[1]!;
  if (b.purpose === "work" && !store.emailDomains(id).includes(domain)) return apiError("wrong_domain", "Ese dominio no es de esta empresa");
  const key = `${b.purpose}|${id}|${email}`;

  if (b.action === "send") {
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    pending.set(key, { code, exp: Date.now() + 10 * 60_000, tries: 0 });
    // Demo: no hay correo real, el código se muestra en pantalla
    return NextResponse.json({ sent: true, demoCode: code }, { headers: noStore });
  }

  const p = pending.get(key);
  if (!p || p.exp < Date.now() || p.tries >= 5) { pending.delete(key); return apiError("invalid_code", "El código ha caducado"); }
  if (p.code !== b.code) { p.tries += 1; return apiError("invalid_code", "Código incorrecto"); }
  pending.delete(key);

  const hash = b.purpose === "work" ? workEmailHash(email, domain) : accountHash(email, id);
  const alreadyRated = store.hasHash(hash);
  const res = NextResponse.json({
    alreadyRated,
    voteToken: alreadyRated ? null : signVoteToken({ h: hash, c: id, t: null, y: null, p: b.purpose === "work" ? "work_email" : "none" }),
  }, { headers: noStore });
  setContributor(res);
  return res;
}
