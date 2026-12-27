"use client";

import { getBackend } from "@/lib/client/backend";

/**
 * Medición anónima del embudo. Solo se envía el nombre del paso y el origen de la visita
 * (el ?o= del enlace difundido); ni cookies, ni IP, ni usuario. Cada paso cuenta una vez
 * por pestaña, así los números se leen como «personas que llegaron a este paso».
 */
export type FunnelStep =
  | "visit" | "search" | "company" | "rate_start" | "code_requested"
  | "code_ok" | "vote_sent" | "proof_added" | "share";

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

export function track(step: FunnelStep): void {
  try {
    const key = `qv_f:${step}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch { /* sin almacenamiento: se cuenta igual */ }
  void getBackend().logFunnel(step, initOrigin()).catch(() => { /* la medición nunca debe romper nada */ });
}
