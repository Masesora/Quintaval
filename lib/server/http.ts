import "server-only";
import { NextResponse } from "next/server";

export type ApiErrorCode =
  | "bad_request"
  | "unsupported_file"
  | "file_too_large"
  | "invalid_document"
  | "invalid_token"
  | "duplicate_vote"
  | "not_found"
  | "rate_limited"
  | "person"
  | "proof_disabled"
  | "wrong_domain"
  | "invalid_code"
  | "internal";

const STATUS: Record<ApiErrorCode, number> = {
  bad_request: 400,
  unsupported_file: 415,
  file_too_large: 413,
  invalid_document: 422,
  invalid_token: 401,
  duplicate_vote: 409,
  not_found: 404,
  rate_limited: 429,
  person: 422,
  proof_disabled: 403,
  wrong_domain: 403,
  invalid_code: 401,
  internal: 500,
};

export function apiError(code: ApiErrorCode, message: string, headers?: HeadersInit) {
  return NextResponse.json({ error: { code, message } }, { status: STATUS[code], headers });
}

export const noStore = { "Cache-Control": "no-store" };

/** Las rutas /api/* son el backend de DEMO. Con Supabase configurado se desactivan. */
export function demoDisabled() {
  return process.env.NEXT_PUBLIC_SUPABASE_URL
    ? NextResponse.json({ error: { code: "not_found", message: "Demo API disabled" } }, { status: 404 })
    : null;
}
