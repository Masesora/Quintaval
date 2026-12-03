import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { CONTRIBUTOR_COOKIE, isValidContributor } from "@/lib/server/crypto";
import { apiError, demoDisabled } from "@/lib/server/http";
import { store } from "@/lib/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Give-to-Get en el servidor: sin contribución verificada no salen los pilares. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const off = demoDisabled();
  if (off) return off;
  const { slug } = await params;
  const jar = await cookies();
  const detail = store.detail(slug.slice(0, 120), isValidContributor(jar.get(CONTRIBUTOR_COOKIE)?.value));
  if (!detail) return apiError("not_found", "Empresa no encontrada");
  return NextResponse.json(detail, { headers: { "Cache-Control": "no-store", Vary: "Cookie" } });
}
