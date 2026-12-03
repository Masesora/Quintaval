import "server-only";
import type { NextResponse } from "next/server";
import type { TenureBucket } from "@/lib/domain";
import { CONTRIBUTOR_COOKIE, CONTRIBUTOR_TTL_MS, signContributor } from "@/lib/server/crypto";

/** Give-to-Get (modo demo): cualquier prueba válida hace contribuyente 12 meses, sin identidad. */
export function setContributor(res: NextResponse) {
  res.cookies.set(CONTRIBUTOR_COOKIE, signContributor(), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
    path: "/", maxAge: Math.floor(CONTRIBUTOR_TTL_MS / 1000),
  });
}

export function tenureBucket(start: string, end: string | null): TenureBucket {
  const [sy, sm] = start.split("-").map(Number) as [number, number];
  const now = new Date();
  const [ey, em] = end ? (end.split("-").map(Number) as [number, number]) : [now.getFullYear(), now.getMonth() + 1];
  const months = (ey - sy) * 12 + (em - sm);
  if (months < 12) return "lt1";
  if (months < 36) return "1to3";
  if (months < 60) return "3to5";
  return "gt5";
}

export function maskId(id: string): string {
  return id.length <= 4 ? "••••" : `${id.slice(0, 2)}${"•".repeat(Math.max(3, id.length - 4))}${id.slice(-2)}`;
}
