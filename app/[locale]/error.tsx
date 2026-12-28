"use client";

import { useEffect } from "react";
import { reloadIfStale, reportError } from "@/lib/client/stale-reload";

/** Error dentro de la web: recarga sola si es una versión antigua; si no, ofrece recargar. */
export default function LocaleError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { if (!reloadIfStale(error)) reportError(error); }, [error]);
  const en = typeof window !== "undefined" && window.location.pathname.startsWith("/en");
  return (
    <main className="mx-auto flex min-h-[70svh] max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="font-serif text-3xl text-ink">{en ? "Something went wrong" : "Algo ha fallado"}</h1>
      <p className="text-sm text-muted-foreground">{en ? "Reload the page to continue." : "Recarga la página para continuar."}</p>
      <div className="flex gap-2">
        <button type="button" onClick={() => window.location.reload()} className="rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-background">
          {en ? "Reload" : "Recargar"}
        </button>
        <button type="button" onClick={() => reset()} className="rounded-full border border-ink/25 px-5 py-2.5 text-sm font-semibold text-ink">
          {en ? "Try again" : "Reintentar"}
        </button>
      </div>
    </main>
  );
}
