"use client";

import { track } from "@/lib/client/funnel";
import { reportBadgeVote } from "@/lib/client/badge-source";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft, Building2, Check, CheckCircle2, FileText, KeyRound, Link2, Loader2, Lock, Mail, MailCheck,
  ScanLine, Share2, ShieldCheck, Upload, UserRound, Vote,
} from "lucide-react";
import {
  ACCEPTED_MIME, LOW_VOTES_NOTICE, MAX_UPLOAD_BYTES, MIN_PUBLIC_VOTES, PILLARS,
  type ExtractedEmployment, type PillarKey, type PublicCompany, type TenureBucket,
} from "@/lib/domain";
import { COUNTRY_CODES, LAUNCH_COUNTRY } from "@/lib/data/catalog";
import { BackendError, getBackend, type EmailPurpose, type ErrorCode, type VoteResult } from "@/lib/client/backend";
import { parseVidaLaboral, RecordParseError } from "@/lib/vida-laboral";
import { cn, fmtPeriod, fmtScore } from "@/lib/utils";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { HighlightPicker } from "@/components/highlights";
import { Faders } from "@/components/faders";
import { Quinteto } from "@/components/quinteto";
import { VerifiedSeal } from "@/components/brand";
import { CompanyPicker } from "@/components/company-picker";

/** Empresa que se va a valorar (desde su ficha o elegida en el primer paso). */
export interface RateTarget { slug: string; name: string; votes: number; acceptsWorkEmail: boolean; country: string }

type Step =
  | "company" | "addLink" | "method" | "workEmail" | "code" | "email" | "sent"
  | "record" | "password" | "upload" | "processing" | "queue" | "rate" | "done" | "summary";
type Proof = "work_email" | "none";
type Scores = Record<PillarKey, number | null>;
type LocalError = ErrorCode | "invalid_email" | "not_record" | "password_wrong" | "invalid_link" | "link_person";

const EMPTY: Scores = { compensation: null, balance: null, leadership: null, culture: null, growth: null };
const STEP_INDEX: Record<Step, number> = {
  company: 0, addLink: 0, method: 1, workEmail: 1, code: 1, email: 1, sent: 1, record: 1, password: 1, upload: 1, processing: 1,
  queue: 2, rate: 2, done: 3, summary: 3,
};
const TENURES: TenureBucket[] = ["lt1", "1to3", "3to5", "gt5"];

/** Token de un solo uso de un voto guardado sin prueba. Solo vive en este dispositivo. */
const upgradeKey = (slug: string) => `qv_upgrade:${slug}`;
/** Valoración pendiente mientras la persona abre el enlace del correo (se lee en app-shell). */
export const PENDING_RATE_KEY = "qv_pending_rate";
/** Espera del código: si el navegador (p. ej. el de WhatsApp) recarga al ir al correo, se vuelve a este paso. */
const CODE_WAIT_KEY = "qv_code_wait";
const CODE_WAIT_TTL = 30 * 60 * 1000;
type CodeWait = { target: RateTarget; email: string; purpose: EmailPurpose; at: number };
const clearCodeWait = () => { try { localStorage.removeItem(CODE_WAIT_KEY); } catch { /* modo privado */ } };
/** Valoración a medias esperando el código, si es reciente. La lee el marco para reabrir el flujo. */
export function readCodeWait(): CodeWait | null {
  try {
    const w = JSON.parse(localStorage.getItem(CODE_WAIT_KEY) ?? "null") as CodeWait | null;
    if (w && typeof w.at === "number" && Date.now() - w.at < CODE_WAIT_TTL && w.target?.slug && w.email) return w;
  } catch { /* valor corrupto o modo privado */ }
  clearCodeWait();
  return null;
}
/** Espera del código de acceso antes de leer el documento (mismo motivo: el navegador de WhatsApp recarga). */
const LOGIN_WAIT_KEY = "qv_login_wait";
type LoginWait = { target: RateTarget | null; email: string; next: "record" | "upload"; at: number };
const clearLoginWait = () => { try { localStorage.removeItem(LOGIN_WAIT_KEY); } catch { /* modo privado */ } };
export function readLoginWait(): LoginWait | null {
  try {
    const w = JSON.parse(localStorage.getItem(LOGIN_WAIT_KEY) ?? "null") as LoginWait | null;
    if (w && typeof w.at === "number" && Date.now() - w.at < CODE_WAIT_TTL && w.email) return w;
  } catch { /* valor corrupto o modo privado */ }
  clearLoginWait();
  return null;
}
/** Código de mejora llegado por el enlace del correo: se guarda para esa empresa en este dispositivo. */
export const storeUpgradeCode = (slug: string, token: string) => saveUpgrade(slug, token);
const readUpgrade = (slug: string) => { try { return localStorage.getItem(upgradeKey(slug)); } catch { return null; } };
const saveUpgrade = (slug: string, token: string) => { try { localStorage.setItem(upgradeKey(slug), token); } catch { /* modo privado */ } };
const dropUpgrade = (slug: string) => { try { localStorage.removeItem(upgradeKey(slug)); } catch { /* modo privado */ } };
const randomToken = () => {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

/** Filas que la IA necesita ver: cabecera, nº de afiliación y empleos con fechas. El resto se tapa. */
const keepForAi = (line: string) =>
  /(VIDA LABORAL|SEGURIDAD SOCIAL|AFILIACI)/i.test(line) || (/\b\d{2}\s?\d{9}\b/.test(line) && /\d{2}[./-]\d{2}[./-]\d{4}/.test(line));

export function VerifyFlow({
  open, target, onClose, onVoted,
}: { open: boolean; target: RateTarget | null; onClose: () => void; onVoted?: () => void }) {
  const { t, f, n, locale, countryName, sectorName } = useI18n();
  const backend = getBackend();
  const [step, setStep] = useState<Step>("company");
  const [company, setCompany] = useState<RateTarget | null>(null);
  const [error, setError] = useState<LocalError | null>(null);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [workEmail, setWorkEmail] = useState("");
  const [linkName, setLinkName] = useState("");
  const [link, setLink] = useState("");
  /** work = prueba por email del trabajo; account = voto sin prueba (cualquier email verificado) */
  const [purpose, setPurpose] = useState<EmailPurpose>("work");
  const [code, setCode] = useState("");
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [proof, setProof] = useState<{ kind: Proof; voteToken: string | null } | null>(null);
  const [tenure, setTenure] = useState<TenureBucket>("lt1");
  const [scores, setScores] = useState<Scores>(EMPTY);
  const [highlights, setHighlights] = useState<string[]>([]);
  const [outcome, setOutcome] = useState<VoteResult | null>(null);
  // Correo con el enlace de mejora: solo si la persona lo pide (un único correo, sin suscripción)
  const [upgradeMail, setUpgradeMail] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const [upgradeCode, setUpgradeCode] = useState<string | null>(null);
  const [country, setCountry] = useState<string>(LAUNCH_COUNTRY);
  const [pdf, setPdf] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [afterLogin, setAfterLogin] = useState<"record" | "upload">("record");
  const [queue, setQueue] = useState<ExtractedEmployment[]>([]);
  const [olderCount, setOlderCount] = useState(0);
  const [qi, setQi] = useState(0);
  const [queueVotes, setQueueVotes] = useState<Record<string, number>>({});
  const [rated, setRated] = useState<{ slug: string; name: string }[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const pdfRef = useRef<HTMLInputElement>(null);

  const reset = useCallback(() => {
    setError(null); setBusy(false); setCode(""); setDemoCode(null); setProof(null); setScores(EMPTY); setHighlights([]);
    setOutcome(null); setPdf(null); setPassword(""); setQueue([]); setQi(0); setRated([]); setOlderCount(0);
  }, []);

  useEffect(() => {
    if (!open) { reset(); return; }
    track("rate_start");
    setCompany(target);
    const wait = target ? readCodeWait() : null;
    if (wait && wait.target.slug === target!.slug) {
      setWorkEmail(wait.email); setPurpose(wait.purpose); setStep("code");
      return;
    }
    const login = readLoginWait();
    if (login && (login.target?.slug ?? null) === (target?.slug ?? null)) {
      setEmail(login.email); setAfterLogin(login.next); setStep("sent");
      return;
    }
    setStep(target ? "method" : "company");
  }, [open, target, reset]);

  useEffect(() => { if (step === "workEmail" || step === "email") track("email_screen"); }, [step]);

  // Reenviar el código: espera de 30 s entre envíos para no saturar el correo
  const [resendAt, setResendAt] = useState(0);
  const [resent, setResent] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (step !== "code" && step !== "sent") { setResendAt(0); setResent(false); return; }
    setResendAt((v) => v || Date.now() + 30_000);
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [step]);
  const resendLeft = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const resendCode = async () => {
    if (resendLeft > 0 || busy) return;
    setBusy(true); setError(null); setResent(false);
    try {
      if (step === "code" && company) {
        const r = await backend.requestEmailCode(workEmail.trim().toLowerCase(), company.slug, locale, purpose);
        setDemoCode(r.demoCode ?? null);
      } else {
        const path = company ? `/${locale}/empresa/${company.slug}?rate=1` : `/${locale}?rate=1`;
        await backend.requestMagicLink(email.trim().toLowerCase(), locale, path);
      }
      setResent(true); setCode(""); setResendAt(Date.now() + 30_000);
    } catch (err) { fail(err); } finally { setBusy(false); }
  };
  const resendBlock = (
    <div className="space-y-2 rounded-lg bg-surface p-3 text-center text-xs text-ink-soft">
      <p>{resent ? t.flow.workEmail.resent : t.flow.workEmail.spamHint}</p>
      <button type="button" onClick={() => void resendCode()} disabled={resendLeft > 0 || busy}
        className="font-semibold text-brand underline-offset-2 hover:underline disabled:text-muted-foreground disabled:no-underline">
        {resendLeft > 0 ? f(t.flow.workEmail.resendIn, { s: resendLeft }) : t.flow.workEmail.resendCode}
      </button>
    </div>
  );

  const fail = (e: unknown) => setError(e instanceof BackendError ? e.code : "internal");
  const go = (s: Step) => { setError(null); setStep(s); };

  // Votos actuales de la empresa del empleo en cola (para el aviso de pocas valoraciones)
  const current = queue[qi];
  useEffect(() => {
    if (step !== "queue" || !current || queueVotes[current.companySlug] != null) return;
    void backend.getCompany(current.companySlug).then((r) => {
      if (r) setQueueVotes((v) => ({ ...v, [current.companySlug]: r.company.votes }));
    });
  }, [step, current, queueVotes, backend]);

  // ---- 1. Empresa --------------------------------------------------------
  const pickCompany = async (c: PublicCompany | null) => {
    if (!c) return;
    setBusy(true);
    try {
      const r = await backend.getCompany(c.slug);
      setCompany({ slug: c.slug, name: c.name, votes: c.votes, acceptsWorkEmail: Boolean(r?.acceptsWorkEmail), country: c.country });
      track("flow_company");
      go("method");
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  // ---- 1b. Empresa que no está: se añade con un enlace (nunca con un nombre suelto)
  const addByLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = link.trim();
    if (!/^(https?:\/\/)?[^\s.]+\.[^\s]{2,}/i.test(url)) return setError("invalid_link");
    setBusy(true); setError(null);
    try {
      const r = await backend.resolveLink({ url: /^https?:\/\//i.test(url) ? url : `https://${url}`, title: linkName || null });
      if (r.status === "person") return setError("link_person");
      if (!r.company) return setError("invalid_link");
      await pickCompany(r.company);
    } catch (err) { fail(err); } finally { setBusy(false); }
  };

  // ---- 2a. Email del trabajo ----------------------------------------------
  const sendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(workEmail)) return setError("invalid_email");
    setBusy(true); setError(null);
    try {
      const r = await backend.requestEmailCode(workEmail.trim().toLowerCase(), company.slug, locale, purpose);
      setDemoCode(r.demoCode ?? null);
      try {
        localStorage.setItem(CODE_WAIT_KEY, JSON.stringify({ target: company, email: workEmail.trim().toLowerCase(), purpose, at: Date.now() } satisfies CodeWait));
      } catch { /* modo privado */ }
      track("code_requested");
      go("code");
    } catch (err) { fail(err); } finally { setBusy(false); }
  };

  const checkCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company || !/^\d{6}$/.test(code)) return setError("invalid_code");
    setBusy(true); setError(null);
    try {
      const r = await backend.verifyEmailCode(workEmail.trim().toLowerCase(), code, company.slug, purpose);
      if (r.alreadyRated || !r.voteToken) return setError("duplicate_vote");
      setProof({ kind: purpose === "work" ? "work_email" : "none", voteToken: r.voteToken });
      clearCodeWait();
      track("code_ok");
      setScores(EMPTY); setHighlights([]);
      go("rate");
    } catch (err) { fail(err); } finally { setBusy(false); }
  };

  // Mientras se espera el código: si la persona pulsa el enlace del correo en vez de escribir el código,
  // la sesión aparece en este navegador y se continúa sola.
  useEffect(() => {
    if (step !== "code" || !company) return;
    let stop = false; let running = false;
    const tick = async () => {
      if (stop || running) return;
      running = true;
      try {
        const r = await backend.finishEmailBySession(workEmail.trim().toLowerCase(), company.slug, purpose);
        if (!r || stop) return;
        stop = true;
        if (r.alreadyRated || !r.voteToken) return setError("duplicate_vote");
        setProof({ kind: purpose === "work" ? "work_email" : "none", voteToken: r.voteToken });
        setScores(EMPTY); setHighlights([]);
        go("rate");
      } catch { /* se reintenta */ } finally { running = false; }
    };
    const id = window.setInterval(tick, 3000);
    const onVisible = () => { if (document.visibilityState === "visible") void tick(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { stop = true; window.clearInterval(id); document.removeEventListener("visibilitychange", onVisible); };
  }, [step, company, workEmail, purpose]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- 2b. Documento: primero sesión con email personal --------------------
  const needSession = async (next: "record" | "upload") => {
    setAfterLogin(next);
    const e = await backend.getSessionEmail();
    if (e) { setEmail(e); go(next); } else go("email");
  };

  const submitEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return setError("invalid_email");
    setError(null); setBusy(true);
    try {
      const path = company ? `/${locale}/empresa/${company.slug}?rate=1` : `/${locale}?rate=1`;
      // Si Supabase devuelve a la portada en vez de a `path`, la app retoma la valoración desde aquí
      try { localStorage.setItem(PENDING_RATE_KEY, JSON.stringify({ path, at: Date.now() })); } catch { /* modo privado */ }
      const r = await backend.requestMagicLink(email.trim().toLowerCase(), locale, path);
      if (r === "signed-in") return go(afterLogin);
      try {
        localStorage.setItem(LOGIN_WAIT_KEY, JSON.stringify({ target: company ?? null, email: email.trim().toLowerCase(), next: afterLogin, at: Date.now() } satisfies LoginWait));
      } catch { /* modo privado */ }
      track("code_requested");
      setCode("");
      go("sent");
    } catch (err) { fail(err); } finally { setBusy(false); }
  };

  const checkLoginCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code)) return setError("invalid_code");
    setBusy(true); setError(null);
    try {
      await backend.verifyLoginCode(email.trim().toLowerCase(), code);
      clearLoginWait();
      try { localStorage.removeItem(PENDING_RATE_KEY); } catch { /* modo privado */ }
      track("code_ok");
      setCode("");
      go(afterLogin);
    } catch (err) { fail(err); } finally { setBusy(false); }
  };

  const startQueue = (list: ExtractedEmployment[], older = 0) => {
    // La empresa de la ficha va primero
    const sorted = company ? [...list].sort((a, b) => Number(b.companySlug === company.slug) - Number(a.companySlug === company.slug)) : list;
    setQueue(sorted.filter((e) => !e.alreadyRated));
    setOlderCount(older);
    setQi(0); setScores(EMPTY); setHighlights([]); setRated([]);
    go("queue");
  };

  // Vida laboral leída en el dispositivo
  const readRecord = async (file: File, pass?: string) => {
    setError(null);
    if (file.type !== "application/pdf") return setError("unsupported_file");
    if (file.size > MAX_UPLOAD_BYTES) return setError("file_too_large");
    setBusy(true);
    try {
      const { pdfLines, PdfPasswordError } = await import("@/lib/client/pdf-text");
      let lines: string[];
      try {
        lines = await pdfLines(file, pass);
      } catch (e) {
        if (e instanceof PdfPasswordError) {
          setPdf(file);
          setStep("password");
          if (e.reason === "wrong") setError("password_wrong");
          return;
        }
        throw e;
      }
      const parsed = parseVidaLaboral(lines);
      setStep("processing");
      const res = await backend.verifyRecord({ country: "ES", workerId: parsed.workerId, employments: parsed.employments });
      track("proof_added");
      startQueue(res.employments, parsed.older.length);
    } catch (e) {
      if (e instanceof RecordParseError) { setError("not_record"); setStep("record"); }
      else { fail(e); setStep(e instanceof BackendError && e.code === "unauthenticated" ? "email" : "record"); }
    } finally {
      setBusy(false);
      setPassword("");
      if (pdfRef.current) pdfRef.current.value = "";
    }
  };

  /** Demo: una vida laboral ficticia, como si se hubiera leído en el móvil. Cada clic = otra persona. */
  const sampleRecord = async () => {
    setBusy(true); setError(null); setStep("processing");
    const naf = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => String(b % 10)).join("");
    const y = new Date().getFullYear();
    try {
      const res = await backend.verifyRecord({
        country: "ES", workerId: naf, employments: [
          { employerName: "BRISA SOFTWARE S.L.", ccc: "28200000021", start: `${y - 4}-03`, end: null },
          { employerName: "HOTELES FARO S.A.", ccc: "03400000045", start: `${y - 8}-06`, end: `${y - 5}-09` },
          { employerName: "CONSTRUCCIONES PONIENTE S.L.", ccc: "46100000017", start: `${y - 9}-01`, end: `${y - 8}-04` },
        ],
      });
      startQueue(res.employments, 1);
    } catch (e) { fail(e); setStep("record"); } finally { setBusy(false); }
  };

  // Último recurso: lectura con IA. Si es PDF, se tapa antes todo salvo empresas y fechas.
  const readWithAi = async (file: File) => {
    setError(null);
    if (!(ACCEPTED_MIME as readonly string[]).includes(file.type)) return setError("unsupported_file");
    if (file.size > MAX_UPLOAD_BYTES) return setError("file_too_large");
    setStep("processing");
    try {
      let toSend = file;
      if (file.type === "application/pdf" && backend.mode === "supabase") {
        const { redactedPng } = await import("@/lib/client/pdf-text");
        toSend = await redactedPng(file, keepForAi);
      }
      const res = await backend.verify(toSend, country);
      startQueue(res.employments);
    } catch (e) {
      fail(e);
      setStep(e instanceof BackendError && e.code === "unauthenticated" ? "email" : "upload");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const sampleAi = () => {
    const rand = crypto.getRandomValues(new Uint8Array(256));
    const blob = new Blob([`%PDF-1.4\n% Quintaval sample ${country}\n`, rand, "\n%%EOF"], { type: "application/pdf" });
    void readWithAi(new File([blob], "quintaval-sample.pdf", { type: "application/pdf" }));
  };

  // ---- 3. Votar ------------------------------------------------------------
  const complete = PILLARS.every((p) => scores[p.key] != null);
  const fullScores = () => scores as Record<PillarKey, number>;

  const submitSingle = async () => {
    if (!company || !proof || !complete) return;
    setBusy(true); setError(null);
    try {
      let r: VoteResult;
      if (proof.kind === "none") {
        const token = randomToken();
        r = await backend.submitRating({ voteToken: proof.voteToken!, upgradeToken: token, tenure, scores: fullScores(), highlights });
        saveUpgrade(company.slug, token);
        setUpgradeCode(token);
        setUpgradeMail("idle");
      } else {
        const upgradeToken = readUpgrade(company.slug) ?? undefined;
        r = await backend.submitRating({ voteToken: proof.voteToken!, upgradeToken, tenure, scores: fullScores(), highlights });
        dropUpgrade(company.slug);
      }
      setOutcome(r);
      setCompany((c) => c && { ...c, votes: r.company.votes });
      reportBadgeVote(company.slug);
      track("vote_sent");
      go("done");
      onVoted?.();
    } catch (e) {
      fail(e);
      if (e instanceof BackendError && e.code === "invalid_token") setStep("method");
    } finally { setBusy(false); }
  };

  const submitQueued = async () => {
    if (!current?.voteToken || !complete) return;
    setBusy(true); setError(null);
    try {
      const upgradeToken = readUpgrade(current.companySlug) ?? undefined;
      await backend.submitRating({ voteToken: current.voteToken, upgradeToken, scores: fullScores(), highlights });
      dropUpgrade(current.companySlug);
      setRated((r) => [...r, { slug: current.companySlug, name: current.companyName }]);
      track("vote_sent");
      onVoted?.();
      nextInQueue();
    } catch (e) {
      fail(e);
      if (e instanceof BackendError && e.code === "duplicate_vote") nextInQueue();
    } finally { setBusy(false); }
  };

  const nextInQueue = () => {
    setScores(EMPTY); setHighlights([]);
    if (qi + 1 >= queue.length) go("summary"); else setQi((i) => i + 1);
  };

  const shareWithColleagues = async (slug: string, name: string) => {
    track("share");
    const url = new URL(`/${locale}/empresa/${slug}?o=compartido`, window.location.origin).toString();
    const text = f(t.share.colleagues, { name });
    if (typeof navigator.share === "function") { try { await navigator.share({ title: name, text, url }); } catch { /* cancelado */ } return; }
    try { await navigator.clipboard.writeText(`${text} ${url}`); } catch { /* sin permiso */ }
  };

  // ---- Render ----------------------------------------------------------------
  const errorText =
    error === "invalid_email" ? t.flow.email.invalid
    : error === "not_record" ? t.flow.record.notRecord
    : error === "password_wrong" ? t.flow.record.passwordWrong
    : error === "invalid_link" ? t.flow.addLink.invalid
    : error === "link_person" ? t.sharePage.person
    : error ? t.errors[error] : null;
  const starsText = (v: number | null) => (v == null ? t.flow.rate.unrated : f(t.flow.rate.stars, { value: fmtScore(v, locale) }));
  const lowVotes = (votes: number | undefined) => votes != null && votes < LOW_VOTES_NOTICE;

  const pillarInputs = <div className="mt-3"><Faders value={scores} onChange={setScores} /><HighlightPicker value={highlights} onChange={setHighlights} /></div>;
  const lowNotice = <p className="mt-3 rounded-md bg-surface px-3 py-2 text-xs text-ink-soft">{t.flow.rate.lowVotes}</p>;

  return (
    <Sheet open={open} onClose={() => { clearCodeWait(); clearLoginWait(); onClose(); }} title={company ? company.name : t.flow.title} closeLabel={t.flow.close}>
      <Progress current={STEP_INDEX[step]} labels={t.flow.steps} aria={f(t.flow.stepOf, { n: STEP_INDEX[step] + 1, total: t.flow.steps.length })} />

      {errorText && (
        <p role="alert" className="mb-4 rounded-md border border-accent/30 bg-accent-soft px-3 py-2 text-sm text-accent-ink">{errorText}</p>
      )}

      {step === "company" && (
        <div className="space-y-4">
          <Heading title={t.flow.company.title} subtitle={t.flow.company.subtitle} />
          <CompanyPicker label={t.flow.company.title} value={null} onChange={(c) => void pickCompany(c)} accent="brand" inline
            onAddByLink={(name) => { setLinkName(name); setLink(""); go("addLink"); }} />
          {busy && <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" aria-hidden />}
          {backend.documentProof && (
            <Option icon={FileText} title={t.flow.company.trajectory} hint={t.flow.company.trajectoryHint}
              onClick={() => void needSession("record")} />
          )}
        </div>
      )}

      {step === "addLink" && (
        <form onSubmit={addByLink} className="space-y-4">
          <Heading title={f(t.flow.addLink.title, { name: linkName })} subtitle={t.flow.addLink.subtitle} />
          <label className="relative block">
            <span className="sr-only">{t.flow.addLink.label}</span>
            <Link2 className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" aria-hidden />
            <input type="text" inputMode="url" autoComplete="url" autoCapitalize="off" spellCheck={false} value={link} onChange={(e) => setLink(e.target.value)} maxLength={2048}
              placeholder={t.flow.addLink.placeholder} aria-label={t.flow.addLink.label}
              className="h-11 w-full rounded-md border bg-background pl-9 pr-3 text-sm text-ink" />
          </label>
          <Button type="submit" variant="cta" size="lg" className="w-full" disabled={busy || !link.trim()}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{t.flow.addLink.submit}
          </Button>
          <p className="text-xs text-muted-foreground">{t.flow.addLink.note}</p>
          <BackLink label={t.flow.rate.back} onClick={() => go("company")} />
        </form>
      )}

      {step === "method" && company && (
        <div className="space-y-3">
          <Heading title={t.flow.method.title} subtitle={t.flow.method.subtitle} />
          <Option icon={Vote} title={t.flow.method.none} hint={t.flow.method.noneHint}
            onClick={() => { setPurpose("account"); setWorkEmail(""); go("workEmail"); }} />
          <p className="pt-2 text-[11px] font-bold uppercase tracking-[0.14em] text-brand">{t.flow.method.provenTitle}</p>
          <Option icon={Mail} title={t.flow.method.workEmail}
            hint={company.acceptsWorkEmail ? t.flow.method.workEmailHint : t.flow.method.workEmailUnavailable}
            disabled={!company.acceptsWorkEmail} onClick={() => { setPurpose("work"); setWorkEmail(""); go("workEmail"); }} />
          {backend.documentProof && company.country === "ES" && (
            <Option icon={FileText} title={t.flow.method.document} hint={t.flow.method.documentHintEs}
              onClick={() => void needSession("record")} />
          )}
          {!target && <BackLink label={t.flow.rate.back} onClick={() => go("company")} />}
        </div>
      )}

      {step === "workEmail" && company && (
        <form onSubmit={sendCode} className="space-y-4">
          <Heading title={purpose === "work" ? t.flow.workEmail.title : t.flow.workEmail.accountTitle}
            subtitle={purpose === "work" ? t.flow.workEmail.subtitle : t.flow.workEmail.accountSubtitle} />
          <EmailInput value={workEmail} onChange={setWorkEmail} placeholder={purpose === "work" ? t.flow.workEmail.placeholder : t.flow.email.placeholder} />
          <p className="flex gap-2 rounded-lg bg-surface p-3 text-xs text-ink-soft">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" aria-hidden /> {t.flow.workEmail.anonymous}
          </p>
          {backend.mode === "demo" && purpose === "work" && (
            <p className="text-xs text-muted-foreground">
              {f(t.flow.workEmail.demoDomains, { domain: `${company.name.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "")}.example` })}
            </p>
          )}
          <Button type="submit" variant="cta" size="lg" className="w-full" disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{busy ? t.flow.workEmail.sending : t.flow.workEmail.send}
          </Button>
          <BackLink label={t.flow.rate.back} onClick={() => go("method")} />
        </form>
      )}

      {step === "code" && (
        <form onSubmit={checkCode} className="space-y-4">
          <Heading title={t.flow.workEmail.codeTitle} subtitle={f(t.flow.workEmail.codeSubtitle, { email: workEmail })} />
          <label className="relative block">
            <span className="sr-only">{t.flow.workEmail.codeLabel}</span>
            <KeyRound className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" aria-hidden />
            <input inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="000000" aria-label={t.flow.workEmail.codeLabel}
              className="h-11 w-full rounded-md border bg-background pl-9 pr-3 font-mono text-lg tracking-[0.4em] text-ink" />
          </label>
          {demoCode && <p className="rounded-md bg-surface px-3 py-2 text-xs text-ink-soft">{f(t.flow.workEmail.demoCode, { code: demoCode })}</p>}
          <Button type="submit" variant="cta" size="lg" className="w-full" disabled={busy || code.length !== 6}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{t.flow.workEmail.verify}
          </Button>
          {resendBlock}
          <BackLink label={t.flow.workEmail.otherEmail} onClick={() => { setCode(""); setResendAt(0); setResent(false); clearCodeWait(); go("workEmail"); }} />
        </form>
      )}

      {step === "email" && (
        <form onSubmit={submitEmail} className="space-y-4">
          <Heading title={t.flow.email.title} subtitle={t.flow.email.subtitle} />
          <EmailInput value={email} onChange={setEmail} placeholder={t.flow.email.placeholder} />
          <Button type="submit" variant="cta" size="lg" className="w-full" disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{busy ? t.flow.email.sending : t.flow.email.submit}
          </Button>
          {backend.mode === "demo" && <p className="text-center text-xs text-muted-foreground">{t.flow.email.demoNote}</p>}
        </form>
      )}

      {step === "sent" && (
        <form onSubmit={checkLoginCode} className="space-y-4">
          <Heading title={t.flow.email.sentTitle} subtitle={f(t.flow.email.sentBody, { email })} />
          <label className="relative block">
            <span className="sr-only">{t.flow.workEmail.codeLabel}</span>
            <KeyRound className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" aria-hidden />
            <input inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="000000" aria-label={t.flow.workEmail.codeLabel}
              className="h-11 w-full rounded-md border bg-background pl-9 pr-3 font-mono text-lg tracking-[0.4em] text-ink" />
          </label>
          <Button type="submit" variant="cta" size="lg" className="w-full" disabled={busy || code.length !== 6}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{t.flow.email.verify}
          </Button>
          {resendBlock}
          <BackLink label={t.flow.email.resend} onClick={() => { setCode(""); setResendAt(0); setResent(false); clearLoginWait(); go("email"); }} />
        </form>
      )}

      {step === "record" && (
        <div className="space-y-4">
          <Heading title={t.flow.record.title} subtitle={t.flow.record.subtitle} />
          <Button variant="cta" size="lg" className="w-full" disabled={busy} onClick={() => pdfRef.current?.click()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Upload className="h-4 w-4" aria-hidden />} {t.flow.record.choose}
          </Button>
          <input ref={pdfRef} type="file" className="sr-only" accept="application/pdf"
            onChange={(e) => { const fl = e.target.files?.[0]; if (fl) void readRecord(fl); }} />
          {backend.mode === "demo" && (
            <Button variant="outline" className="w-full" onClick={() => void sampleRecord()} disabled={busy}>
              <FileText className="h-4 w-4" aria-hidden /> {t.flow.record.sample}
            </Button>
          )}
          <p className="flex gap-2 rounded-lg bg-surface p-3 text-xs text-muted-foreground">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" aria-hidden /> {t.flow.record.sends}
          </p>
        </div>
      )}

      {step === "password" && pdf && (
        <form onSubmit={(e) => { e.preventDefault(); void readRecord(pdf, password); }} className="space-y-4">
          <Heading title={t.flow.record.passwordTitle} subtitle={t.flow.record.passwordHint} />
          <label className="block">
            <span className="sr-only">{t.flow.record.passwordLabel}</span>
            <input type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)}
              placeholder={t.flow.record.passwordLabel} className="h-11 w-full rounded-md border bg-background px-3 text-sm text-ink" />
          </label>
          <Button type="submit" variant="cta" size="lg" className="w-full" disabled={busy || !password}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{t.flow.record.open}
          </Button>
        </form>
      )}

      {step === "upload" && (
        <div className="space-y-4">
          <Heading title={t.flow.upload.title} subtitle={t.flow.upload.subtitle} />
          <Select label={t.flow.upload.countryLabel} value={country} onChange={setCountry}
            options={COUNTRY_CODES.map((c) => ({ value: c, label: countryName(c) }))} />
          <button type="button" onClick={() => fileRef.current?.click()}
            className="flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed bg-surface px-4 py-8 text-center transition-colors hover:border-brand/50">
            <Upload className="h-6 w-6 text-brand" aria-hidden />
            <span className="text-sm font-medium text-ink">{t.docTypes[country as keyof typeof t.docTypes] ?? country}</span>
            <span className="text-xs text-muted-foreground">{t.flow.upload.formats}</span>
          </button>
          <input ref={fileRef} type="file" className="sr-only" accept="application/pdf,image/png,image/jpeg"
            onChange={(e) => { const fl = e.target.files?.[0]; if (fl) void readWithAi(fl); }} />
          {backend.mode === "demo" && (
            <Button variant="outline" className="w-full" onClick={sampleAi}><FileText className="h-4 w-4" aria-hidden /> {t.flow.upload.sample}</Button>
          )}
          <ul className="space-y-2 rounded-lg bg-surface p-3 text-xs text-muted-foreground">
            <li className="flex gap-2"><Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" aria-hidden /> {t.flow.upload.privacy1}</li>
            <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" aria-hidden /> {t.flow.upload.privacy2}</li>
          </ul>
        </div>
      )}

      {step === "processing" && (
        <div className="space-y-4 py-6 text-center" aria-live="polite">
          <Loader2 className="mx-auto h-8 w-8 animate-spin text-brand" aria-hidden />
          <p className="text-sm text-ink-soft">{t.flow.stages[1]}</p>
        </div>
      )}

      {step === "queue" && (
        queue.length === 0 ? (
          <div className="space-y-4 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-brand" aria-hidden />
            <p className="text-sm text-ink">{t.flow.queue.nothing}</p>
            <Button variant="outline" onClick={onClose}>{t.flow.close}</Button>
          </div>
        ) : current && (
          <div>
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-base font-semibold text-ink">{t.flow.queue.title}</h3>
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{f(t.flow.queue.progress, { i: qi + 1, n: queue.length })}</span>
            </div>
            <div className="mt-3 flex items-center gap-3 rounded-lg border p-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-surface"><Building2 className="h-4 w-4 text-ink" aria-hidden /></span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-ink">{current.companyName}</span>
                <span className="block text-xs text-muted-foreground">
                  {fmtPeriod(current.periodStart, current.periodEnd, locale, t.flow.period)} · {t.tenure[current.tenure]} · {sectorName(current.sector)}
                </span>
              </span>
            </div>
            {lowVotes(queueVotes[current.companySlug]) && lowNotice}
            {pillarInputs}
            <div className="mt-4 grid grid-cols-[auto_1fr] gap-2">
              <Button variant="outline" size="lg" onClick={nextInQueue} disabled={busy}>{t.flow.queue.skip}</Button>
              <Button variant="cta" size="lg" disabled={!complete || busy} onClick={() => void submitQueued()}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                {complete ? t.flow.rate.submit : f(t.flow.rate.incomplete, { n: PILLARS.length })}
              </Button>
            </div>
            {olderCount > 0 && qi === 0 && <p className="mt-3 text-xs text-muted-foreground">{olderCount === 1 ? t.flow.queue.olderOne : f(t.flow.queue.older, { n: olderCount })}</p>}
          </div>
        )
      )}

      {step === "rate" && company && proof && (
        <div>
          <BackLink label={t.flow.rate.back} onClick={() => go("method")} />
          {lowVotes(company.votes) && lowNotice}
          <div className="mt-3">
            <Select label={t.flow.rate.tenure} value={tenure} onChange={(v) => setTenure(v as TenureBucket)}
              options={TENURES.map((x) => ({ value: x, label: `${t.flow.rate.tenure}: ${t.tenure[x]}` }))} />
          </div>
          {pillarInputs}
          <Button variant="cta" size="lg" className="mt-4 w-full" disabled={!complete || busy} onClick={() => void submitSingle()}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {!complete ? f(t.flow.rate.incomplete, { n: PILLARS.length }) : proof.kind === "none" ? t.flow.rate.submitNone : t.flow.rate.submit}
          </Button>
        </div>
      )}

      {step === "done" && outcome && company && (
        <div className="space-y-5 text-center">
          <Stamp counted={outcome.counted} scores={scores} />
          <div>
            <h3 className="font-serif text-3xl font-normal tracking-tight text-ink">{t.flow.done.title}</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {outcome.upgraded ? t.flow.done.upgraded : outcome.counted ? t.flow.done.counted : t.flow.done.notCounted}
            </p>
            {!outcome.counted && !outcome.upgraded && upgradeCode && (
              upgradeMail === "sent" ? (
                <p className="mt-2 text-sm text-ink">{t.flow.done.upgradeMailed}</p>
              ) : (
                <div className="mt-3 space-y-1">
                  <Button variant="outline" size="sm" className="rounded-full" disabled={upgradeMail === "sending"}
                    onClick={() => {
                      setUpgradeMail("sending");
                      void backend.sendUpgradeCode(outcome.company.slug, upgradeCode, locale)
                        .then((ok) => setUpgradeMail(ok ? "sent" : "failed"));
                    }}>
                    {upgradeMail === "sending" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Mail className="h-4 w-4" aria-hidden />}
                    {t.flow.done.upgradeMailAsk}
                  </Button>
                  <p className="text-xs text-muted-foreground">{upgradeMail === "failed" ? t.flow.done.upgradeMailFailed : t.flow.done.upgradeMailNote}</p>
                </div>
              )
            )}
          </div>
          <div className="flex items-center justify-between rounded-md border p-4 text-left">
            <span>
              <span className="block font-semibold text-ink">{outcome.company.name}</span>
              <span className="text-xs text-muted-foreground">{f(t.flow.done.votes, { n: n(outcome.company.votes) })}</span>
            </span>
            <span className="font-serif text-4xl font-light tabular-nums text-ink">{fmtScore(outcome.company.overall, locale)}</span>
          </div>
          <p className="text-sm text-ink">
            {outcome.rank
              ? f(t.flow.done.rank, { country: outcome.rank.country, global: outcome.rank.global })
              : outcome.company.unlockRemaining === 1 ? t.flow.done.toRankingOne
              : f(t.flow.done.toRanking, { n: Math.max(outcome.company.unlockRemaining, 0) || MIN_PUBLIC_VOTES })}
          </p>
          <p className="flex gap-2 text-left text-xs text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-brand" aria-hidden /> {t.flow.done.anonymous}
          </p>
          <div className="grid gap-2">
            {!outcome.counted && <Button variant="cta" onClick={() => go("method")}>{t.flow.done.addProof}</Button>}
            <Button variant="outline" className="rounded-full bg-ink text-background hover:bg-ink/90" onClick={() => void shareWithColleagues(company.slug, company.name)}>
              <Share2 className="h-4 w-4" aria-hidden /> {t.flow.done.tellColleagues}
            </Button>
            <Link href={`/${locale}/empresa/${outcome.company.slug}`} onClick={onClose}
              className="inline-flex h-10 items-center justify-center rounded-md px-4 text-sm font-semibold text-brand underline-offset-4 hover:underline">
              {f(t.flow.done.viewCompany, { name: outcome.company.name })}
            </Link>
          </div>
        </div>
      )}

      {step === "summary" && (
        <div className="space-y-4">
          <div className="text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-brand" aria-hidden />
            <h3 className="mt-2 text-lg font-semibold text-ink">
              {rated.length === 0 ? t.flow.done.summaryNone : rated.length === 1 ? t.flow.done.summaryOne : f(t.flow.done.summaryTitle, { n: rated.length })}
            </h3>
          </div>
          <ul className="divide-y rounded-xl border">
            {rated.map((r) => (
              <li key={r.slug} className="flex items-center gap-2 px-3 py-2.5">
                <Check className="h-4 w-4 shrink-0 text-brand" aria-hidden />
                <Link href={`/${locale}/empresa/${r.slug}`} onClick={onClose} className="min-w-0 flex-1 truncate text-sm font-medium text-ink hover:text-brand">{r.name}</Link>
                <Button variant="outline" size="sm" onClick={() => void shareWithColleagues(r.slug, r.name)} aria-label={`${t.flow.done.tellColleagues}: ${r.name}`}>
                  <Share2 className="h-4 w-4" aria-hidden /> <span className="hidden sm:inline">{t.flow.done.tellColleagues}</span>
                </Button>
              </li>
            ))}
          </ul>
          <p className="flex gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-brand" aria-hidden /> {t.flow.done.anonymous}
          </p>
        </div>
      )}
    </Sheet>
  );
}

/** El sello: cae como un tampón y su anillo gira despacio. Dentro, el quinteto que acabas de votar. */
function Stamp({ counted, scores }: { counted: boolean; scores: Scores }) {
  const { t } = useI18n();
  const full = PILLARS.every((p) => scores[p.key] != null) ? (scores as Record<PillarKey, number>) : null;
  const ink = counted ? "#0B625D" : "#555963";
  const ring = counted ? t.flow.done.stampRing : t.flow.done.pendingRing;
  return (
    <div className="qv-stamp relative mx-auto h-56 w-56" style={{ color: ink }}>
      <svg viewBox="0 0 290 290" className="qv-spin absolute inset-0 h-full w-full" role="img" aria-label={counted ? t.flow.done.stamp : t.flow.done.pending}>
        <defs><path id="qv-ring" d="M145,145 m-112,0 a112,112 0 1,1 224,0 a112,112 0 1,1 -224,0" /></defs>
        <circle cx="145" cy="145" r="140" fill="none" stroke="currentColor" strokeWidth="5" />
        <circle cx="145" cy="145" r="128" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="145" cy="145" r="96" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <text fontFamily="Inter, sans-serif" fontSize="13" fontWeight="700" letterSpacing="4" fill="currentColor"><textPath href="#qv-ring">{ring} {ring}</textPath></text>
      </svg>
      <div className="absolute inset-x-0 top-[26%] flex flex-col items-center">
        <span className="h-12 w-24"><Quinteto scores={full} color={ink} lowColor={counted ? "#FF4FA3" : ink} gap={4} delay={0.7} /></span>
        <span className="mt-2 font-serif text-2xl font-semibold tracking-wide">{counted ? t.flow.done.stamp : t.flow.done.pending}</span>
      </div>
    </div>
  );
}

function Heading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div>
      <h3 className="text-lg font-semibold text-ink">{title}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
    </div>
  );
}

function Option({ icon: Icon, title, hint, onClick, disabled, muted }: {
  icon: typeof Mail; title: string; hint: string; onClick: () => void; disabled?: boolean; muted?: boolean;
}) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={cn("flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors hover:border-brand/50 hover:bg-surface disabled:cursor-not-allowed disabled:opacity-55",
        muted && "border-dashed")}>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-surface"><Icon className="h-4 w-4 text-brand" aria-hidden /></span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ink">{title}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
    </button>
  );
}

function EmailInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="relative block">
      <span className="sr-only">Email</span>
      <UserRound className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" aria-hidden />
      <input type="email" required autoComplete="email" inputMode="email" value={value}
        onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className="h-11 w-full rounded-md border bg-background pl-9 pr-3 text-sm text-ink" />
    </label>
  );
}

function BackLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-ink">
      <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> {label}
    </button>
  );
}

function Progress({ current, labels, aria }: { current: number; labels: string[]; aria: string }) {
  return (
    <ol className="mb-5 flex items-center gap-1.5" aria-label={aria}>
      {labels.map((l, i) => (
        <li key={l} className="flex-1">
          <span className={cn("block h-1 rounded-full transition-colors", i < current ? "bg-brand" : i === current ? "bg-accent" : "bg-track")} />
          <span className={cn("mt-1 hidden text-[10px] sm:block", i === current ? "font-medium text-ink" : "text-muted-foreground")}>{l}</span>
        </li>
      ))}
    </ol>
  );
}
