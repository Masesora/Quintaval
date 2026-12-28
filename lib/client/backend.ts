"use client";

/**
 * Capa de datos del cliente. Dos implementaciones con el mismo contrato:
 *  - demo:     API routes de Next.js + repositorio en memoria + verificador simulado
 *  - supabase: RPC sobre el esquema `app`, Magic Link real, Edge Functions y Realtime
 * Se activa Supabase automáticamente si existen NEXT_PUBLIC_SUPABASE_URL y _ANON_KEY.
 */

import { SUPABASE_PUBLIC_KEY } from "@/lib/supabase-key";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CompanyDetail, PillarChampion, PillarScores, PublicCompany, RankingOrder, TenureBucket, VerificationResult } from "@/lib/domain";
import type { RecordEmployment } from "@/lib/vida-laboral";
import type { Locale } from "@/lib/i18n";
import { mapCompany, type CompanyRow } from "@/lib/map-company";

export { mapCompany };

export type ErrorCode =
  | "bad_request" | "unsupported_file" | "file_too_large" | "invalid_document" | "invalid_token"
  | "duplicate_vote" | "not_found" | "rate_limited" | "unauthenticated" | "internal" | "network"
  | "person" | "proof_disabled" | "wrong_domain" | "invalid_code";

export class BackendError extends Error {
  constructor(public code: ErrorCode, message?: string) {
    super(message ?? code);
  }
}

export interface RankingQuery { q: string; country: string; sector: string; order: RankingOrder; limit: number }
export interface RankingResult { items: PublicCompany[]; stats: { companies: number; votes: number } | null }
export interface VoteResult {
  company: PublicCompany;
  rank: { global: number; country: number } | null;
  /** false = voto guardado sin prueba: no cuenta hasta que llegue la prueba */
  counted: boolean;
  /** true = un voto sin prueba anterior ha pasado a contar */
  upgraded?: boolean;
}
export interface CompanyResult {
  company: PublicCompany;
  rank: { global: number; country: number } | null;
  /** La empresa tiene un dominio verificado: se puede probar con el email corporativo */
  acceptsWorkEmail: boolean;
}
export interface LinkResult { status: "found" | "created" | "person" | "invalid"; company: PublicCompany | null }
export type EmailPurpose = "work" | "account";
export interface EmailProof { voteToken: string | null; alreadyRated: boolean }
export interface RatingInput {
  scores: PillarScores;
  /** Token de voto: con prueba, o "none" (email verificado) */
  voteToken: string;
  /** Votos sin prueba: token que guarda el dispositivo para añadir la prueba después */
  upgradeToken?: string;
  tenure?: TenureBucket;
  /** «Lo que destacas»: códigos marcados (opcional) */
  highlights?: string[];
}
export interface RecordInput { country: "ES"; workerId: string; employments: RecordEmployment[] }

/** Eventos en vivo: qué empresa ha recibido un voto. */
export type LiveEvent = { type: "vote"; id: string; votes: number };

export interface Backend {
  mode: "demo" | "supabase";
  listCompanies(q: RankingQuery, signal?: AbortSignal): Promise<RankingResult>;
  unlockCandidates(country: string, limit: number): Promise<PublicCompany[]>;
  /** Mejor empresa de cada pilar en la Bolsa (de un país o de todos) */
  champions(country: string): Promise<PillarChampion[]>;
  getCompany(slug: string): Promise<CompanyResult | null>;
  /** Pilares (Give-to-Get, decidido en el servidor) */
  getCompanyDetail(slug: string): Promise<CompanyDetail | null>;
  /** Devuelve función de baja. */
  subscribe(onEvent: (e: LiveEvent) => void, onStatus: (live: boolean) => void): () => void;
  getSessionEmail(): Promise<string | null>;
  requestMagicLink(email: string, locale: Locale, next?: string): Promise<"sent" | "signed-in">;
  /** Prueba con documento (lectura en el móvil o con IA). Desactivada hasta la consulta legal. */
  documentProof: boolean;
  /** Lectura con IA: último recurso (fotos, otros países). */
  verify(file: File, country: string): Promise<VerificationResult>;
  /** Vida laboral leída en el dispositivo: solo viajan NAF, CCC, razones sociales y fechas. */
  verifyRecord(input: RecordInput): Promise<VerificationResult>;
  /** Email corporativo: envía un código de 6 cifras. En la demo lo devuelve para mostrarlo. */
  /** purpose: "work" = prueba por email del trabajo; "account" = voto sin prueba con cualquier email. */
  requestEmailCode(email: string, slug: string, locale: Locale, purpose: EmailPurpose): Promise<{ demoCode?: string }>;
  verifyEmailCode(email: string, code: string, slug: string, purpose: EmailPurpose): Promise<EmailProof>;
  /** Si la persona entró con el enlace del correo (en otra pestaña), completa la prueba sin código. null si aún no hay sesión con ese email. */
  finishEmailBySession(email: string, slug: string, purpose: EmailPurpose): Promise<EmailProof | null>;
  /** Envía a la persona (a su correo de sesión) el enlace con su código de mejora. false si no se pudo. */
  sendUpgradeCode(slug: string, code: string, locale: Locale): Promise<boolean>;
  submitRating(input: RatingInput): Promise<VoteResult>;
  resolveLink(input: { url?: string | null; text?: string | null; title?: string | null }): Promise<LinkResult>;
  /** Error técnico del navegador (mensaje y ruta, sin datos personales). */
  logClientError(path: string, message: string): Promise<void>;
  /** Medición anónima del embudo (paso + origen). */
  logFunnel(step: string, origin: string): Promise<void>;
  /** Número de empresas del directorio por sector (letra ISIC). */
  sectorOverview(country: string): Promise<{ sector: string; companies: number }[]>;
  /** Empresas del directorio de un sector. */
  listDirectory(sector: string, country: string, limit: number, offset: number): Promise<PublicCompany[]>;
  /** Inicia sesión con el código de 6 cifras del correo (paso previo a leer el documento). */
  verifyLoginCode(email: string, code: string): Promise<void>;
  /** Panel privado: entrar con código de 6 cifras (solo cuentas existentes). */
  panelSendCode(email: string): Promise<void>;
  panelVerify(email: string, code: string): Promise<void>;
  /** Panel privado: embudo de los últimos días. Lanza "not_found" si la cuenta no es administradora. */
  panelFunnel(days: number): Promise<{ day: string; step: string; origin: string; n: number }[]>;
}

// ---------------------------------------------------------------------------
// DEMO
// ---------------------------------------------------------------------------

async function parse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new BackendError((data?.error?.code as ErrorCode) ?? "internal", data?.error?.message);
  return data as T;
}

const JSON_HEADERS = { "Content-Type": "application/json" };

const demo: Backend = {
  mode: "demo",
  async logFunnel() { /* la demo no mide */ },
  async logClientError() { /* la demo no registra */ },
  async sectorOverview() { return []; },
  async listDirectory() { return []; },
  async verifyLoginCode() { /* la demo entra directamente */ },
  async panelSendCode() { throw new BackendError("internal"); },
  async panelVerify() { throw new BackendError("internal"); },
  async panelFunnel() { return []; },
  async listCompanies(q, signal) {
    const qs = new URLSearchParams({ q: q.q, country: q.country, sector: q.sector, order: q.order, limit: String(q.limit) });
    try {
      return await parse<RankingResult>(await fetch(`/api/companies?${qs}`, { signal, cache: "no-store" }));
    } catch (e) {
      if ((e as Error).name === "AbortError" || e instanceof BackendError) throw e;
      throw new BackendError("network");
    }
  },
  async unlockCandidates(country, limit) {
    const qs = new URLSearchParams({ mode: "unlock", country, limit: String(limit) });
    return (await parse<RankingResult>(await fetch(`/api/companies?${qs}`, { cache: "no-store" }))).items;
  },
  async champions(country) {
    const qs = new URLSearchParams({ mode: "champions", country });
    return (await parse<{ champions: PillarChampion[] }>(await fetch(`/api/companies?${qs}`, { cache: "no-store" }))).champions;
  },
  async getCompany(slug) {
    const res = await fetch(`/api/companies/${encodeURIComponent(slug)}`, { cache: "no-store" });
    if (res.status === 404) return null;
    return parse<CompanyResult>(res);
  },
  async getCompanyDetail(slug) {
    const res = await fetch(`/api/companies/${encodeURIComponent(slug)}/detail`, { cache: "no-store", credentials: "same-origin" });
    if (res.status === 404) return null;
    return parse<CompanyDetail>(res);
  },
  subscribe(onEvent, onStatus) {
    let es: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout>;
    let closed = false;
    const connect = () => {
      es = new EventSource("/api/stream");
      es.addEventListener("ready", () => onStatus(true));
      es.addEventListener("company_updated", (ev) => {
        const d = JSON.parse((ev as MessageEvent).data);
        onEvent({ type: "vote", id: d.id, votes: d.votes });
      });
      es.onerror = () => {
        onStatus(false);
        es?.close();
        if (!closed) retry = setTimeout(connect, 3000);
      };
    };
    connect();
    return () => { closed = true; es?.close(); clearTimeout(retry); };
  },
  async getSessionEmail() {
    try { return sessionStorage.getItem("qv_demo_email"); } catch { return null; }
  },
  async requestMagicLink(email) {
    await new Promise((r) => setTimeout(r, 700));
    try { sessionStorage.setItem("qv_demo_email", email); } catch { /* modo privado */ }
    return "signed-in";
  },
  documentProof: true,
  async verify(file, country) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("country", country);
    return parse<VerificationResult>(await fetch("/api/verify", { method: "POST", body: fd }));
  },
  async verifyRecord(input) {
    return parse<VerificationResult>(await fetch("/api/record", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(input) }));
  },
  async requestEmailCode(email, slug, _locale, purpose) {
    const r = await parse<{ demoCode: string }>(await fetch("/api/work-email", {
      method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ action: "send", slug, email, purpose }),
    }));
    return { demoCode: r.demoCode };
  },
  async verifyEmailCode(email, code, slug, purpose) {
    return parse<EmailProof>(await fetch("/api/work-email", {
      method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ action: "verify", slug, email, code, purpose }),
    }));
  },
  async finishEmailBySession() { return null; },
  async sendUpgradeCode() { return false; },
  async submitRating(input) {
    return parse<VoteResult>(await fetch("/api/ratings", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(input) }));
  },
  async resolveLink(input) {
    return parse<LinkResult>(await fetch("/api/resolve-link", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(input) }));
  },
};

// ---------------------------------------------------------------------------
// SUPABASE
// ---------------------------------------------------------------------------

async function functionError(error: unknown): Promise<BackendError> {
  const { FunctionsHttpError } = await import("@supabase/supabase-js");
  if (error instanceof FunctionsHttpError) {
    const body = await error.context.json().catch(() => null);
    const status = (error.context as Response).status;
    if (status === 401 && !body?.error?.code) return new BackendError("unauthenticated");
    return new BackendError((body?.error?.code as ErrorCode) ?? "internal", body?.error?.message);
  }
  return new BackendError("network");
}

/** El SDK de Supabase (~80 kB) solo se descarga cuando el modo Supabase está activo. */
function supabaseBackend(url: string, key: string): Backend {
  let clientP: Promise<SupabaseClient> | null = null;
  const client = () =>
    (clientP ??= import("@supabase/ssr").then(({ createBrowserClient }) => createBrowserClient(url, key)));
  return {
    mode: "supabase",
    async logClientError(path, message) {
      await (await client()).schema("app").rpc("log_client_error", { p_path: path, p_message: message });
    },
    async logFunnel(step, origin) {
      const app = (await client()).schema("app");
      await app.rpc("log_funnel", { p_step: step, p_origin: origin });
    },
    async sectorOverview(country) {
      const app = (await client()).schema("app");
      const { data, error } = await app.rpc("get_sector_overview", { p_country: country || null });
      if (error) throw new BackendError("internal", error.message);
      return ((data ?? []) as { sector: string; companies: number }[]).map((r) => ({ sector: r.sector, companies: Number(r.companies) }));
    },
    async panelSendCode(email) {
      const { error } = await (await client()).auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
      if (error) throw new BackendError("internal", error.message);
    },
    async verifyLoginCode(email, code) {
      const { error } = await (await client()).auth.verifyOtp({ email, token: code, type: "email" });
      if (error) throw new BackendError("invalid_code", error.message);
    },
    async panelVerify(email, code) {
      const { error } = await (await client()).auth.verifyOtp({ email, token: code, type: "email" });
      if (error) throw new BackendError("invalid_code", error.message);
    },
    async panelFunnel(days) {
      const sb = await client();
      const { data: s } = await sb.auth.getSession();
      if (!s.session) throw new BackendError("unauthenticated");
      const { data, error } = await sb.schema("app").rpc("get_funnel", { p_days: days });
      if (error) throw new BackendError(error.code === "42501" ? "not_found" : "internal", error.message);
      return ((data ?? []) as { day: string; step: string; origin: string; n: number }[]);
    },
    async listDirectory(sector, country, limit, offset) {
      const app = (await client()).schema("app");
      const { data, error } = await app.rpc("list_directory", { p_sector: sector || null, p_country: country || null, p_limit: limit, p_offset: offset });
      if (error) throw new BackendError("internal", error.message);
      return ((data ?? []) as CompanyRow[]).map(mapCompany);
    },
    async listCompanies(q, signal) {
      const app = (await client()).schema("app");
      const call = q.q
        ? app.rpc("search_companies", { p_query: q.q, p_country: q.country || null, p_sector: q.sector || null, p_limit: q.limit })
        : app.rpc("get_ranking", { p_country: q.country || null, p_sector: q.sector || null, p_order: q.order, p_limit: q.limit, p_offset: 0 });
      const [list, stats] = await Promise.all([
        signal ? call.abortSignal(signal) : call,
        app.rpc("get_stats"),
      ]);
      if (list.error) throw new BackendError("internal", list.error.message);
      const s = stats.data as { companies: number; votes: number }[] | { companies: number; votes: number } | null;
      return {
        items: ((list.data ?? []) as CompanyRow[]).map(mapCompany),
        stats: Array.isArray(s) ? (s[0] ?? null) : s,
      };
    },
    async unlockCandidates(country, limit) {
      const app = (await client()).schema("app");
      const { data, error } = await app.rpc("get_unlock_candidates", { p_country: country || null, p_limit: limit });
      if (error) throw new BackendError("internal", error.message);
      return ((data ?? []) as CompanyRow[]).map(mapCompany);
    },
    async champions(country) {
      const app = (await client()).schema("app");
      const { data, error } = await app.rpc("get_pillar_champions", { p_country: country || null });
      if (error) throw new BackendError("internal", error.message);
      return (data ?? []) as PillarChampion[];
    },
    async getCompany(slug) {
      const app = (await client()).schema("app");
      const { data, error } = await app.rpc("get_company_public", { p_slug: slug });
      if (error) throw new BackendError("internal", error.message);
      const row = (data as CompanyRow[] | null)?.[0];
      if (!row) return null;
      const [{ data: rank }, { data: accepts }] = await Promise.all([
        app.rpc("company_rank", { p_company_id: row.id }),
        app.rpc("company_accepts_work_email", { p_slug: slug }),
      ]);
      const r = (rank as { global: number; country: number }[] | null)?.[0];
      return {
        company: mapCompany(row),
        rank: r ? { global: Number(r.global), country: Number(r.country) } : null,
        acceptsWorkEmail: Boolean(accepts),
      };
    },
    async getCompanyDetail(slug) {
      const app = (await client()).schema("app");
      const { data, error } = await app.rpc("get_company_detail", { p_slug: slug });
      if (error) throw new BackendError("internal", error.message);
      if (!data) return null;
      const d = data as { locked: boolean; scores: Record<string, number | string> | null; highlights?: Record<string, number | string> | null };
      return {
        locked: d.locked,
        highlights: d.highlights ? Object.fromEntries(Object.entries(d.highlights).map(([k, v]) => [k, Number(v)])) : null,
        scores: d.scores
          ? (Object.fromEntries(Object.entries(d.scores).map(([k, v]) => [k, Number(v)])) as PillarScores)
          : null,
      };
    },
    subscribe(onEvent, onStatus) {
      let cancelled = false;
      let cleanup = () => {};
      void client().then((sb) => {
        if (cancelled) return;
        const ch = sb
          .channel("rankings")
          .on("broadcast", { event: "company_updated" }, ({ payload }) =>
            onEvent({ type: "vote", id: String(payload.id), votes: Number(payload.votes_count) }))
          .subscribe((status) => onStatus(status === "SUBSCRIBED"));
        cleanup = () => { void sb.removeChannel(ch); };
      });
      return () => { cancelled = true; cleanup(); };
    },
    async getSessionEmail() {
      const { data } = await (await client()).auth.getSession();
      return data.session?.user.email ?? null;
    },
    async requestMagicLink(email, locale, next) {
      const { error } = await (await client()).auth.signInWithOtp({
        email,
        options: {
          // Dirección de vuelta fija, sin parámetros: coincide exactamente con la lista de Supabase.
          // A qué valoración volver lo guarda verify-flow en el dispositivo (PENDING_RATE_KEY).
          emailRedirectTo: `${window.location.origin}/auth/callback`,
          data: { locale }, // la plantilla de email usa {{ .Data.locale }}
        },
      });
      if (error) throw new BackendError(error.status === 429 ? "rate_limited" : "internal", error.message);
      return "sent";
    },
    documentProof: process.env.NEXT_PUBLIC_ENABLE_DOCUMENT_PROOF !== "false", // vida laboral activa (20/12); "false" la apaga
    async verify(file, country) {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("country", country);
      const { data, error } = await (await client()).functions.invoke("verify-document", { body: fd });
      if (error) throw await functionError(error);
      return data as VerificationResult;
    },
    async verifyRecord(input) {
      const { data, error } = await (await client()).functions.invoke("verify-record", { body: input });
      if (error) throw await functionError(error);
      return data as VerificationResult;
    },
    async requestEmailCode(email, _slug, locale) {
      // Código de 6 cifras de Supabase Auth (la plantilla incluye {{ .Token }}). Es también el acceso.
      const { error } = await (await client()).auth.signInWithOtp({ email, options: { shouldCreateUser: true, data: { locale } } });
      if (error) throw new BackendError(error.status === 429 ? "rate_limited" : "internal", error.message);
      return {};
    },
    async verifyEmailCode(email, code, slug, purpose) {
      const sb = await client();
      const { error: otpError } = await sb.auth.verifyOtp({ email, token: code, type: "email" });
      if (otpError) throw new BackendError("invalid_code", otpError.message);
      const { data, error } = await sb.functions.invoke("verify-work-email", { body: { slug, purpose } });
      if (error) throw await functionError(error);
      return data as EmailProof;
    },
    async sendUpgradeCode(slug, code, locale) {
      try {
        const { error } = await (await client()).functions.invoke("send-upgrade-code", { body: { slug, code, locale } });
        return !error;
      } catch { return false; }
    },
    async finishEmailBySession(email, slug, purpose) {
      const sb = await client();
      const { data: s } = await sb.auth.getSession();
      if (s.session?.user.email?.toLowerCase() !== email) return null;
      const { data, error } = await sb.functions.invoke("verify-work-email", { body: { slug, purpose } });
      if (error) throw await functionError(error);
      return data as EmailProof;
    },
    async submitRating(input) {
      const { data, error } = await (await client()).functions.invoke("submit-rating", { body: input });
      if (error) throw await functionError(error);
      return { company: mapCompany(data.company), rank: data.rank ?? null, counted: Boolean(data.counted), upgraded: Boolean(data.upgraded) };
    },
    async resolveLink(input) {
      const { data, error } = await (await client()).functions.invoke("resolve-link", { body: input });
      if (error) throw await functionError(error);
      return { status: data.status, company: data.company ? mapCompany(data.company) : null };
    },
  };
}

// ---------------------------------------------------------------------------

let instance: Backend | null = null;

export function getBackend(): Backend {
  if (instance) return instance;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = SUPABASE_PUBLIC_KEY;
  instance = url && key ? supabaseBackend(url, key) : demo;
  return instance;
}
