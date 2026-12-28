"use client";

import { useEffect } from "react";
import { reloadIfStale, reportError } from "@/lib/client/stale-reload";

/** Último recurso si falla la propia estructura de la página. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => { if (!reloadIfStale(error)) reportError(error); }, [error]);
  return (
    <html lang="es">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#F2EADB", color: "#0F172A", fontFamily: "Georgia, serif", textAlign: "center", padding: 24 }}>
        <div>
          <h1 style={{ fontWeight: 400 }}>Algo ha fallado</h1>
          <p style={{ fontFamily: "Arial, sans-serif", fontSize: 14 }}>Recarga la página para continuar.</p>
          <button type="button" onClick={() => window.location.reload()}
            style={{ marginTop: 8, padding: "10px 22px", borderRadius: 999, border: 0, background: "#0F172A", color: "#F2EADB", fontWeight: 600 }}>
            Recargar
          </button>
        </div>
      </body>
    </html>
  );
}
