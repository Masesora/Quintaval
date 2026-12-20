import { z } from "zod";
import { NextResponse } from "next/server";
import { isValidStep } from "@/lib/domain";
import { verifyVoteToken } from "@/lib/server/crypto";
import { apiError, demoDisabled, noStore } from "@/lib/server/http";
import { clientKey, rateLimit } from "@/lib/server/rate-limit";
import { DuplicateVoteError, NotFoundError, store } from "@/lib/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const step = z.number().refine(isValidStep, "Valor entre 1.0 y 5.0 en pasos de 0.5");
const Body = z.object({
  /** Token firmado: con prueba, o "none" (email verificado, sin prueba). */
  voteToken: z.string().min(20).max(2048),
  /** Token aleatorio que guarda el dispositivo; el servidor solo guarda su sha256. */
  upgradeToken: z.string().regex(/^[A-Za-z0-9_-]{32,64}$/).optional(),
  tenure: z.enum(["lt1", "1to3", "3to5", "gt5"]).optional(),
  highlights: z.array(z.string().regex(/^[rclup][1-8]$/)).max(40).optional(),
  scores: z.object({ compensation: step, balance: step, leadership: step, culture: step, growth: step }).strict(),
}).strict();

export async function POST(req: Request) {
  const off = demoDisabled();
  if (off) return off;
  const rl = rateLimit(`vote:${clientKey(req)}`, 30, 60 * 60_000);
  if (!rl.ok) return apiError("rate_limited", "Demasiadas peticiones", { "Retry-After": String(rl.retryAfterS) });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError("bad_request", parsed.error.issues[0]?.message ?? "Datos no válidos");
  const b = parsed.data;

  try {
    const token = verifyVoteToken(b.voteToken);
    if (!token) return apiError("invalid_token", "La verificación ha caducado. Vuelve a empezar.");

    // Sin prueba: cuenta con peso 0,1. Una huella por email y empresa; token para añadir la prueba
    if (token.p === "none") {
      if (!b.upgradeToken) return apiError("bad_request", "Falta el token de mejora");
      const company = store.submitRating({
        hash: token.h, companyId: token.c, scores: b.scores, tenure: b.tenure ?? "lt1", endYear: null,
        proof: "none", upgradeToken: b.upgradeToken,
      });
      return NextResponse.json({ company, rank: store.rankOf(company.id), counted: false }, { status: 201, headers: noStore });
    }

    // Un voto sin prueba recibe ahora su prueba (pasa a pesar 1)
    if (b.upgradeToken) {
      const upgraded = store.upgradeRating(b.upgradeToken, token.c, token.h, token.p);
      if (upgraded) {
        return NextResponse.json({ company: upgraded, rank: store.rankOf(upgraded.id), counted: true, upgraded: true }, { status: 201, headers: noStore });
      }
    }

    const company = store.submitRating({
      hash: token.h, companyId: token.c, scores: b.scores, tenure: token.t ?? b.tenure ?? "lt1",
      endYear: token.y, proof: token.p,
    });
    return NextResponse.json({ company, rank: store.rankOf(company.id), counted: true }, { status: 201, headers: noStore });
  } catch (err) {
    if (err instanceof DuplicateVoteError) return apiError("duplicate_vote", err.message);
    if (err instanceof NotFoundError) return apiError("not_found", err.message);
    console.error("[ratings]", err instanceof Error ? err.name : "unknown");
    return apiError("internal", "No se pudo registrar el voto");
  }
}
