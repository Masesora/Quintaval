"use client";

import { getBackend } from "@/lib/client/backend";

/**
 * Medición anónima del embudo. Solo se envía el nombre del paso y el origen de la visita
 * (el ?o= del enlace difundido); ni cookies, ni IP, ni usuario. Cada paso cuenta una vez
 * por pestaña, así los números se leen como «personas que llegaron a este paso».
 */
export type FunnelStep =
  | "visit" | "search" | "search_empty" | "company" | "rate_start" | "flow_company" | "email_screen"
  | "code_requested" | "code_ok" | "vote_sent" | "proof_added" | "share";

const ORIGIN_KEY = "qv_o";

function clean(o: string): string {
  return o.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
}

/** Lee el origen una sola vez por pestaña: ?o= del enlace, o de dónde viene la visita. */
export function initOrigin(): string {
  try {
    const saved = sessionStorage.getItem(ORIGIN_KEY);
    if (saved) return saved;
    const fromUrl = new URLSearchParams(window.location.search).get("o");
    let origin = fromUrl ? clean(fromUrl) : "";
    if (!origin) {
      const ref = document.referrer ? new URL(document.referrer).hostname : "";
      if (!ref || ref === window.location.hostname) origin = "directo";
      else if (/google\./.test(ref)) origin = "google";
      else if (/(facebook|instagram|fb\.|t\.co|twitter|x\.com|linkedin|tiktok)/.test(ref)) origin = "redes";
      else if (/whatsapp|wa\.me/.test(ref)) origin = "whatsapp";
      else origin = "otros";
    }
    sessionStorage.setItem(ORIGIN_KEY, origin || "directo");
    return origin || "directo";
  } catch {
    return "directo";
  }
}

const BOT_UA = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|meta-external|whatsapp|telegram|discord|embedly|bufferbot|google-|bingpreview|yandex|baidu|ahrefs|semrush|python|curl|wget|axios|node-fetch|go-http/i;

/** Robots, capturas automáticas y pestañas abiertas en segundo plano no cuentan como personas. */
function isAutomated(): boolean {
  try {
    if ((navigator as Navigator & { webdriver?: boolean }).webdriver) return true;
    if (BOT_UA.test(navigator.userAgent)) return true;
    if (!navigator.languages || navigator.languages.length === 0) return true;
  } catch { return true; }
  return false;
}

let visitTimer: number | undefined;

export function track(step: FunnelStep): void {
  if (typeof window === "undefined" || isAutomated()) return;
  // La visita solo cuenta si la página se ve de verdad durante un momento (los robots y las
  // previsualizaciones cargan y se van, o la cargan oculta).
  if (step === "visit") {
    if (visitTimer) return;
    const arm = () => {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", arm);
      visitTimer = window.setTimeout(() => { if (document.visibilityState === "visible") send("visit"); }, 2000);
    };
    if (document.visibilityState === "visible") arm(); else document.addEventListener("visibilitychange", arm);
    return;
  }
  send(step);
}

function send(step: FunnelStep): void {
  try {
    const key = `qv_f:${step}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch { /* sin almacenamiento: se cuenta igual */ }
  void getBackend().logFunnel(step, initOrigin()).catch(() => { /* la medición nunca debe romper nada */ });
}
