import { z } from "zod";
import { NextResponse } from "next/server";
import type { ExtractedEmployment, VerificationResult } from "@/lib/domain";
import { recordHash, signVoteToken } from "@/lib/server/crypto";
import { apiError, demoDisabled, noStore } from "@/lib/server/http";
import { clientKey, rateLimit } from "@/lib/server/rate-limit";
import { store } from "@/lib/server/store";
import { maskId, setContributor, tenureBucket } from "@/lib/server/vote";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const YM = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const Body = z.object({
  country: z.literal("ES"),
  workerId: z.string().regex(/^\d{10,12}$/),
  employments: z.array(z.object({
    employerName: z.string().min(2).max(160),
    ccc: z.string().regex(/^\d{11}$/),
    start: YM,
    end: YM.nullable(),
  }).strict()).min(1).max(40),
}).strict();

/**
 * Vida laboral leída en el dispositivo. Aquí solo llegan el número de afiliación
 * (para la huella), los CCC, las razones sociales y las fechas. El documento
 * no sale del móvil.
 */
export async function POST(req: Request) {
  const off = demoDisabled();
  if (off) return off;
  const rl = rateLimit(`record:${clientKey(req)}`, 10, 60 * 60_000);
  if (!rl.ok) return apiError("rate_limited", "Demasiados intentos", { "Retry-After": String(rl.retryAfterS) });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError("bad_request", parsed.error.issues[0]?.message ?? "Datos no válidos");
  const { country, workerId, employments } = parsed.data;

  const out: ExtractedEmployment[] = [];
  for (const e of employments) {
    const company = store.resolveEmployer(country, e.ccc, e.employerName);
    if (!company) continue; // persona física: no se publica
    const hash = recordHash(workerId, `${country}:CCC:${e.ccc}`, e.start);
    const alreadyRated = store.hasHash(hash);
    const tenure = tenureBucket(e.start, e.end);
    out.push({
      companyId: company.id,
      companyName: company.name,
      companySlug: company.slug,
      taxIdMasked: maskId(e.ccc),
      country,
      sector: company.sector,
      periodStart: e.start,
      periodEnd: e.end,
      tenure,
      alreadyRated,
      voteToken: alreadyRated ? null : signVoteToken({
        h: hash, c: company.id, t: tenure, y: e.end ? Number(e.end.slice(0, 4)) : null, p: "official_record",
      }),
    });
  }
  if (out.length === 0) return apiError("invalid_document", "No hay empleos que se puedan valorar");

  const body: VerificationResult = { documentType: "ES_VIDA_LABORAL", country, employments: out, receipt: { bytesWiped: 0, stored: false } };
  const res = NextResponse.json(body, { headers: noStore });
  setContributor(res);
  return res;
}
