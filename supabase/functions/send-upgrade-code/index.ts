// Supabase Edge Function · send-upgrade-code  (Quintaval)
// Tras un voto sin prueba, envía a la persona (a su propio correo, el de la sesión)
// un enlace con su código de mejora para añadir la prueba más tarde, desde cualquier
// dispositivo. No guarda nada: el código solo existe en el móvil y en ese correo.
// Secrets: RESEND_API_KEY, ALLOWED_ORIGINS. Remitente: hola@quintaval.es (dominio verificado en Resend).
import postgres from "npm:postgres@3.4.5";
import { ipLimited, sessionUser } from "../_shared/auth.ts";
import { fail, json, preflight } from "../_shared/http.ts";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 2 });
const SITE = "https://www.quintaval.es";
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

Deno.serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;
  if (req.method !== "POST") return fail(req, "bad_request", 405);
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return fail(req, "not_configured", 503);

  const user = await sessionUser(req);
  if (!user?.email) return fail(req, "unauthenticated", 401);
  if (ipLimited(req, "upgrade-mail", 10, 86_400_000)) return fail(req, "rate_limited", 429);

  const b = await req.json().catch(() => null);
  const slug = typeof b?.slug === "string" ? b.slug.slice(0, 160) : "";
  const code = typeof b?.code === "string" && /^[A-Za-z0-9_-]{32,64}$/.test(b.code) ? b.code : null;
  const locale = b?.locale === "en" ? "en" : "es";
  if (!slug || !code) return fail(req, "bad_request", 400);

  const [c] = await sql`select display_name from app.companies where slug = ${slug}`;
  if (!c) return fail(req, "not_found", 404);
  const name = esc(String(c.display_name));
  const link = `${SITE}/${locale}/empresa/${encodeURIComponent(slug)}?mejora=${code}`;

  const html = `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F2EADB;padding:32px 12px;font-family:Arial,Helvetica,sans-serif">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#0F172A;border-radius:16px;overflow:hidden">
<tr><td style="padding:28px 32px 0;color:#F2EADB;font-family:Georgia,serif;font-size:22px">Quintaval</td></tr>
<tr><td style="padding:24px 32px 0;font-family:Georgia,serif;font-size:30px;line-height:1.15;color:#F2EADB">Tu voto ya cuenta.<br><span style="color:#FF4FA3;font-style:italic">Puede valer 10 veces más.</span></td></tr>
<tr><td style="padding:20px 32px 0;color:#CBD5E1;font-size:15px;line-height:1.55">Has valorado <strong style="color:#F2EADB">${name}</strong>. Si añades tu vida laboral o una nómina, tu voto pesará 10 veces más en su nota. Puedes hacerlo cuando quieras, desde cualquier móvil u ordenador, con este enlace:</td></tr>
<tr><td align="center" style="padding:28px 32px"><a href="${link}" style="display:inline-block;background:#FF4FA3;color:#0F172A;text-decoration:none;font-weight:bold;font-size:16px;border-radius:999px;padding:14px 28px">Añadir mi prueba</a></td></tr>
<tr><td style="padding:0 32px 28px;color:#CBD5E1;font-size:14px;line-height:1.5">El documento se lee en tu propio dispositivo y no se guarda. Tu voto sigue sin llevar tu nombre ni tu correo.</td></tr>
<tr><td style="padding:16px 32px;background:#1FB2AA;color:#0F172A;font-size:13px;line-height:1.5">Guarda este correo: el enlace es la única forma de mejorar este voto desde otro dispositivo. No lo reenvíes.</td></tr>
</table>
<p style="max-width:480px;margin:16px auto 0;color:#475569;font-size:12px">Quintaval · hola@quintaval.es</p>
</td></tr></table>`;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: "Quintaval <hola@quintaval.es>",
      to: [user.email],
      subject: `Tu voto en ${String(c.display_name)} puede valer 10 veces más`,
      html,
    }),
  });
  if (!res.ok) { console.error("[send-upgrade-code] resend", res.status); return fail(req, "internal", 502); }
  return json(req, { sent: true });
});
