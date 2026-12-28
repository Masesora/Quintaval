import { getBackend } from "@/lib/client/backend";

/**
 * Tras publicar una versión nueva, una pestaña abierta desde antes puede pedir piezas de código
 * que ya no existen. En ese caso se recarga sola una vez (como mucho cada 30 s) en vez de romperse.
 */
const STALE = /ChunkLoadError|Loading chunk|Loading CSS chunk|dynamically imported module|Importing a module script failed|error loading dynamically imported/i;

export function reloadIfStale(error: unknown): boolean {
  const msg = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  if (!STALE.test(msg)) return false;
  try {
    const last = Number(sessionStorage.getItem("qv_stale_reload") ?? 0);
    if (Date.now() - last < 30_000) return false;
    sessionStorage.setItem("qv_stale_reload", String(Date.now()));
  } catch { /* sin almacenamiento: recargar igualmente */ }
  window.location.reload();
  return true;
}

/** Envía el mensaje técnico del error (sin datos de la persona) para poder arreglarlo. */
export function reportError(error: unknown): void {
  try {
    const e = error as Error & { digest?: string; stack?: string };
    const msg = `${e?.name ?? "Error"}: ${e?.message ?? String(error)}${e?.digest ? ` [${e.digest}]` : ""} | ${(e?.stack ?? "").split("\n").slice(1, 3).join(" ").trim()}`;
    void getBackend().logClientError(window.location.pathname, msg).catch(() => {});
  } catch { /* nunca romper más */ }
}
