/**
 * Origen de la visita cuando llega desde una etiqueta Quintaval insertada en otra
 * web (?ref=etiqueta). Se guarda solo el dominio, en la sesión del navegador,
 * para atribuir el voto si la persona vota después.
 */
const KEY = "qv_badge_ref";

function send(slug: string, kind: "click" | "vote", host: string | null) {
  void fetch("/api/etiqueta/evento", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ slug, kind, host }),
    keepalive: true,
  }).catch(() => undefined);
}

export function captureBadgeClick(slug: string) {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get("ref") !== "etiqueta") return;
    const host = document.referrer ? new URL(document.referrer).hostname : null;
    sessionStorage.setItem(KEY, JSON.stringify({ slug, host }));
    send(slug, "click", host);
    url.searchParams.delete("ref");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  } catch { /* sin almacenamiento: no se atribuye */ }
}

export function reportBadgeVote(slug: string) {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return;
    const ref = JSON.parse(raw) as { slug?: string; host?: string | null };
    if (ref.slug !== slug) return;
    sessionStorage.removeItem(KEY);
    send(slug, "vote", ref.host ?? null);
  } catch { /* nada */ }
}
