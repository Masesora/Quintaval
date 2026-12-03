import { createClient } from "npm:@supabase/supabase-js@2";

/** Usuario de la sesión (Magic Link o código por email). La identidad nunca toca el voto. */
export async function sessionUser(req: Request) {
  const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: { user } } = await supa.auth.getUser();
  return user;
}

/** Pruebas con documento: desactivadas hasta la consulta legal (ENABLE_DOCUMENT_PROOF=true para activarlas). */
export const documentProofEnabled = () => Deno.env.get("ENABLE_DOCUMENT_PROOF") === "true";

/** Límite por IP en memoria de la instancia. Complementa el de Supabase y el cortafuegos. */
const hits = new Map<string, number[]>();
export function ipLimited(req: Request, bucket: string, limit: number, windowMs: number) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(key, list);
  if (hits.size > 20_000) hits.clear();
  return list.length > limit;
}
