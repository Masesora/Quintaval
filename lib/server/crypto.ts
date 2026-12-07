import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { ProofKind, TenureBucket } from "@/lib/domain";

function secret(name: "VERIFY_PEPPER" | "VOTE_TOKEN_SECRET"): string {
  const v = process.env[name];
  if (v && v.length >= 32) return v;
  if (process.env.NODE_ENV === "production") {
    throw new Error(`${name} no configurado (mínimo 32 caracteres)`);
  }
  return `dev-only-insecure-${name}-do-not-use-in-production`;
}

/**
 * Hash anti-duplicado. HMAC (no SHA plano) para que no se pueda reconstruir por
 * diccionario aunque se filtre la tabla: el pepper vive fuera de la BD.
 *
 * Clave: identificador del TRABAJADOR extraído del documento (NAF/SSN/CURP),
 * no el email. Con email, una persona con 5 correos votaría 5 veces.
 */
export function antiDuplicateHash(input: { workerId: string; companyId: string; periodStart: string }): string {
  const material = [
    input.workerId.replace(/[^A-Za-z0-9]/g, "").toUpperCase(),
    input.companyId,
    input.periodStart,
  ].join("|");
  return createHmac("sha256", secret("VERIFY_PEPPER")).update(material).digest("hex");
}

export interface VoteTokenPayload {
  h: string; // hash anti-duplicado
  c: string; // companyId
  t: TenureBucket | null; // null: la persona elige la antigüedad al votar (email corporativo)
  y: number | null; // año fin (null = vigente)
  p: ProofKind; // tipo de prueba ("none" = solo email verificado)
  exp: number; // epoch ms
}

/** Huella de la prueba por email corporativo: un voto por email y dominio de empresa. */
export function workEmailHash(email: string, domain: string): string {
  return createHmac("sha256", secret("VERIFY_PEPPER"))
    .update(["EMAIL", email.trim().toLowerCase(), `DOMAIN:${domain}`].join("|")).digest("hex");
}

/**
 * Huella de un voto sin prueba: email verificado + empresa. Impide que un mismo
 * email vote dos veces la misma empresa. El email nunca se guarda.
 */
export function accountHash(email: string, companyId: string): string {
  return createHmac("sha256", secret("VERIFY_PEPPER"))
    .update(["ACCOUNT", email.trim().toLowerCase(), `COMPANY:${companyId}`].join("|")).digest("hex");
}

/** Huella del documento oficial: identificador del empleador tal como figura en él. */
export function recordHash(workerId: string, employerKey: string, periodStart: string): string {
  return createHmac("sha256", secret("VERIFY_PEPPER"))
    .update([workerId.replace(/[^A-Za-z0-9]/g, "").toUpperCase(), employerKey, periodStart].join("|")).digest("hex");
}

const b64u = (b: Buffer) => b.toString("base64url");

export function signVoteToken(payload: Omit<VoteTokenPayload, "exp">, ttlMs = 10 * 60_000): string {
  const body = b64u(Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + ttlMs })));
  const sig = b64u(createHmac("sha256", secret("VOTE_TOKEN_SECRET")).update(body).digest());
  return `${body}.${sig}`;
}

export function verifyVoteToken(token: string): VoteTokenPayload | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", secret("VOTE_TOKEN_SECRET")).update(body).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as VoteTokenPayload;
    if (typeof payload.exp !== "number" || payload.exp < Date.now()) return null;
    if (!/^[a-f0-9]{64}$/.test(payload.h)) return null;
    if (!payload.p) payload.p = "official_record";
    return payload;
  } catch {
    return null;
  }
}

/** Cookie de contribuyente del MODO DEMO (equivale a private.contributors). Solo caducidad, sin identidad. */
export const CONTRIBUTOR_COOKIE = "qv_contrib";
export const CONTRIBUTOR_TTL_MS = 365 * 24 * 60 * 60 * 1000;

export function signContributor(): string {
  const exp = String(Date.now() + CONTRIBUTOR_TTL_MS);
  const sig = createHmac("sha256", secret("VOTE_TOKEN_SECRET")).update(`contrib:${exp}`).digest("base64url");
  return `${exp}.${sig}`;
}

export function isValidContributor(value: string | undefined): boolean {
  if (!value) return false;
  const [exp, sig] = value.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const expected = createHmac("sha256", secret("VOTE_TOKEN_SECRET")).update(`contrib:${exp}`).digest();
  const given = Buffer.from(sig, "base64url");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
