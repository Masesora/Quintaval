import { z } from "zod";
import { NextResponse } from "next/server";
import {
  ACCEPTED_MIME,
  MAX_UPLOAD_BYTES,
  type ExtractedEmployment,
  type TenureBucket,
  type VerificationResult,
} from "@/lib/domain";
import { COUNTRY_CODES } from "@/lib/data/catalog";
import { antiDuplicateHash, signVoteToken } from "@/lib/server/crypto";
import { setContributor, tenureBucket } from "@/lib/server/vote";
import { apiError, demoDisabled, noStore } from "@/lib/server/http";
import { clientKey, rateLimit } from "@/lib/server/rate-limit";
import { store } from "@/lib/server/store";
import { InvalidDocumentError, sniffMime, verifier } from "@/lib/server/verifier";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Fields = z.object({
  country: z.enum(COUNTRY_CODES),
});

/**
 * POST multipart/form-data { file, country }
 * El documento vive SOLO en esta función: se lee a un buffer, se parsea, se
 * sobrescribe con ceros y se descarta. No hay disco, ni bucket, ni log del contenido.
 */
export async function POST(req: Request) {
  const off = demoDisabled();
  if (off) return off;
  const rl = rateLimit(`verify:${clientKey(req)}`, 10, 60 * 60_000);
  if (!rl.ok) return apiError("rate_limited", "Demasiados intentos. Inténtalo más tarde.", { "Retry-After": String(rl.retryAfterS) });

  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_UPLOAD_BYTES + 64 * 1024) return apiError("file_too_large", "El archivo supera 10 MB");

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return apiError("bad_request", "Formulario no válido");
  }

  const parsed = Fields.safeParse({ country: form.get("country") });
  if (!parsed.success) return apiError("bad_request", "País no soportado");
  const file = form.get("file");
  if (!(file instanceof File)) return apiError("bad_request", "Falta el documento");
  if (file.size === 0) return apiError("bad_request", "El documento está vacío");
  if (file.size > MAX_UPLOAD_BYTES) return apiError("file_too_large", "El archivo supera 10 MB");

  const t0 = performance.now();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const bytesWiped = bytes.byteLength;

  try {
    const mime = sniffMime(bytes);
    if (!mime || !(ACCEPTED_MIME as readonly string[]).includes(mime)) {
      return apiError("unsupported_file", "Formato no admitido. Sube un PDF, PNG o JPG.");
    }

    const raw = await verifier.extract(bytes, mime, parsed.data.country);

    const employments: ExtractedEmployment[] = raw.employments.flatMap((e) => {
      const company = store.getCompany(e.companyId);
      if (!company) return [];
      const hash = antiDuplicateHash({ workerId: raw.workerId, companyId: company.id, periodStart: e.periodStart });
      const alreadyRated = store.hasHash(hash);
      const tenure = tenureBucket(e.periodStart, e.periodEnd);
      const endYear = e.periodEnd ? Number(e.periodEnd.slice(0, 4)) : null;
      return [{
        companyId: company.id,
        companyName: company.name,
        taxIdMasked: maskTaxId(company.taxId),
        country: company.country,
        sector: company.sector,
        periodStart: e.periodStart,
        periodEnd: e.periodEnd,
        tenure,
        alreadyRated,
        voteToken: alreadyRated ? null : signVoteToken({ h: hash, c: company.id, t: tenure, y: endYear, p: "official_record" }),
        companySlug: company.slug,
      }];
    });

    const body: VerificationResult = {
      documentType: raw.documentType,
      country: parsed.data.country,
      employments,
      receipt: { processedInMs: Math.round(performance.now() - t0), bytesWiped, stored: false },
    };
    const res = NextResponse.json(body, { headers: noStore });
    // Give-to-Get: verificó un documento → contribuyente 12 meses (sin empresa ni identidad)
    if (employments.length > 0) {
      setContributor(res);
    }
    return res;
  } catch (err) {
    if (err instanceof InvalidDocumentError) return apiError("invalid_document", err.message);
    console.error("[verify] fallo de extracción", err instanceof Error ? err.name : "unknown"); // nunca el contenido
    return apiError("internal", "No se pudo procesar el documento");
  } finally {
    bytes.fill(0); // borrado explícito del buffer
  }
}

function maskTaxId(id: string): string {
  return id.length <= 4 ? "••••" : `${id.slice(0, 2)}${"•".repeat(Math.max(3, id.length - 4))}${id.slice(-2)}`;
}
