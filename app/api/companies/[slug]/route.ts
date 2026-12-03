import { NextResponse } from "next/server";
import { apiError, demoDisabled } from "@/lib/server/http";
import { store } from "@/lib/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const off = demoDisabled();
  if (off) return off;
  const { slug } = await params;
  const company = store.getBySlug(slug.slice(0, 120));
  if (!company) return apiError("not_found", "Empresa no encontrada");
  return NextResponse.json(
    { company, rank: store.rankOf(company.id), acceptsWorkEmail: store.emailDomains(company.id).length > 0 },
    { headers: { "Cache-Control": "no-store" } },
  );
}
