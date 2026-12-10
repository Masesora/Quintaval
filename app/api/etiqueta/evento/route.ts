import { z } from "zod";
import { NextResponse } from "next/server";
import { hostOf, logBadge } from "@/lib/server/badge";
import { clientKey, rateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  slug: z.string().regex(/^[a-z0-9-]{1,120}$/),
  kind: z.enum(["click", "vote"]),
  host: z.string().max(253).nullable(),
}).strict();

/** Clic o voto que llega desde una etiqueta insertada en otra web. */
export async function POST(req: Request) {
  const rl = rateLimit(`badge:${clientKey(req)}`, 30, 60 * 60_000);
  if (!rl.ok) return new NextResponse(null, { status: 204 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return new NextResponse(null, { status: 204 });
  await logBadge(parsed.data.slug, parsed.data.kind, hostOf(parsed.data.host));
  return new NextResponse(null, { status: 204 });
}
