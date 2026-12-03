import { z } from "zod";
import { NextResponse } from "next/server";
import { parseShared } from "@/lib/link-parser";
import { apiError, demoDisabled, noStore } from "@/lib/server/http";
import { clientKey, rateLimit } from "@/lib/server/rate-limit";
import { store } from "@/lib/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  url: z.string().max(2048).nullish(),
  text: z.string().max(4000).nullish(),
  title: z.string().max(500).nullish(),
}).strict();

/** Lo compartido (enlace de Maps, LinkedIn, oferta o web) → ficha de empresa. */
export async function POST(req: Request) {
  const off = demoDisabled();
  if (off) return off;
  const rl = rateLimit(`link:${clientKey(req)}`, 60, 60 * 60_000);
  if (!rl.ok) return apiError("rate_limited", "Demasiadas peticiones", { "Retry-After": String(rl.retryAfterS) });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError("bad_request", "Datos no válidos");
  const r = store.resolveLink(parseShared(parsed.data));
  return NextResponse.json(r, { headers: noStore });
}
