// CORS + respuestas JSON. ALLOWED_ORIGINS = "https://quintaval.com,https://www.quintaval.com,http://localhost:3000"
const allowed = (Deno.env.get("ALLOWED_ORIGINS") ?? "http://localhost:3000").split(",").map((s) => s.trim());

export function cors(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") ?? "";
  return {
    "Access-Control-Allow-Origin": allowed.includes(origin) ? origin : allowed[0]!,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

export const preflight = (req: Request) =>
  req.method === "OPTIONS" ? new Response("ok", { headers: cors(req) }) : null;

export function json(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors(req), "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export const fail = (req: Request, code: string, status: number, message?: string) =>
  json(req, { error: { code, message } }, status);

export function tenureBucket(start: string, end: string | null): "lt1" | "1to3" | "3to5" | "gt5" {
  const [sy, sm] = start.split("-").map(Number) as [number, number];
  const d = new Date();
  const [ey, em] = end ? (end.split("-").map(Number) as [number, number]) : [d.getFullYear(), d.getMonth() + 1];
  const m = (ey - sy) * 12 + (em - sm);
  return m < 12 ? "lt1" : m < 36 ? "1to3" : m < 60 ? "3to5" : "gt5";
}
