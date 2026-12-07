// Deno · WebCrypto. Mismo contrato que lib/server/crypto.ts (Next.js).
const enc = new TextEncoder();

async function hmacKey(secret: string) {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

/** employerKey = "PAÍS:TIPO:IDENTIFICADOR" tal como figura en el documento (p. ej. "ES:CCC:28123456789"). */
export async function antiDuplicateHash(pepper: string, workerId: string, employerKey: string, periodStart: string) {
  const material = [workerId.replace(/[^A-Za-z0-9]/g, "").toUpperCase(), employerKey, periodStart].join("|");
  return new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(pepper), enc.encode(material)));
}

const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
export const toHex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");

export async function signToken(secret: string, payload: Record<string, unknown>, ttlMs = 600_000) {
  const body = b64u(enc.encode(JSON.stringify({ ...payload, exp: Date.now() + ttlMs })));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(body)));
  return `${body}.${b64u(sig)}`;
}

export async function verifyToken<T>(secret: string, token: string): Promise<T | null> {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const ok = await crypto.subtle.verify("HMAC", await hmacKey(secret), fromB64u(sig), enc.encode(body));
  if (!ok) return null;
  const p = JSON.parse(new TextDecoder().decode(fromB64u(body)));
  return typeof p.exp === "number" && p.exp > Date.now() ? (p as T) : null;
}

/** Huella de la prueba por email corporativo: un voto por email y dominio de empresa. */
export async function workEmailHash(pepper: string, email: string, domain: string) {
  const material = ["EMAIL", email.trim().toLowerCase(), `DOMAIN:${domain}`].join("|");
  return new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(pepper), enc.encode(material)));
}

/** Huella de un voto sin prueba: email verificado + empresa (un voto por email y empresa). */
export async function accountHash(pepper: string, email: string, companyId: string) {
  const material = ["ACCOUNT", email.trim().toLowerCase(), `COMPANY:${companyId}`].join("|");
  return new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(pepper), enc.encode(material)));
}

/** sha256 del token de mejora que guarda el dispositivo (el token en claro nunca se guarda). */
export async function sha256(s: string) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)));
}
