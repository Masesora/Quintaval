import { store, type StoreEvent } from "@/lib/server/store";
import { demoDisabled } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Server-Sent Events: emite agregados públicos tras cada voto.
 * En producción se sustituye por el canal Realtime 'rankings' de Supabase
 * (broadcast desde el trigger private.broadcast_company_update).
 */
export async function GET(req: Request) {
  const off = demoDisabled();
  if (off) return off;
  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: string, data: unknown) =>
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));

      // La nota es pública desde el primer voto: basta con avisar de qué empresa cambió
      const onEvent = (e: StoreEvent) => send("company_updated", e);
      store.events.on("event", onEvent);
      const ping = setInterval(() => controller.enqueue(encoder.encode(": ping\n\n")), 25_000);
      send("ready", store.stats());

      cleanup = () => {
        clearInterval(ping);
        store.events.off("event", onEvent);
      };
      req.signal.addEventListener("abort", () => {
        cleanup();
        try { controller.close(); } catch { /* ya cerrado */ }
      });
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
