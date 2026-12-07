import { z } from "zod";
import { NextResponse } from "next/server";
import { COUNTRY_CODES, SECTOR_CODES } from "@/lib/data/catalog";
import { apiError, demoDisabled } from "@/lib/server/http";
import { store } from "@/lib/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Query = z.object({
  q: z.string().trim().max(80).optional(),
  country: z.enum(COUNTRY_CODES).optional(),
  sector: z.enum(SECTOR_CODES).optional(),
  order: z.enum(["best", "worst"]).default("best"),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  mode: z.enum(["ranking", "unlock", "champions"]).default("ranking"),
});

export async function GET(req: Request) {
  const off = demoDisabled();
  if (off) return off;
  const params = Object.fromEntries(
    [...new URL(req.url).searchParams.entries()].filter(([, v]) => v !== ""),
  );
  const parsed = Query.safeParse(params);
  if (!parsed.success) return apiError("bad_request", "Parámetros no válidos");

  const { mode, ...q } = parsed.data;
  if (mode === "champions") {
    return NextResponse.json({ champions: store.champions(q.country) }, { headers: { "Cache-Control": "no-store" } });
  }
  const items = mode === "unlock" ? store.unlockCandidates(q.country, q.limit) : store.ranking(q);
  return NextResponse.json(
    { items, stats: store.stats() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
