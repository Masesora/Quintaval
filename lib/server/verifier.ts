import "server-only";
import { createHash } from "node:crypto";
import { store } from "@/lib/server/store";

/**
 * Contrato del motor de verificación. La implementación real (Edge Function +
 * LLM de visión) devuelve exactamente esta forma. Nada más sale del parser.
 */
export interface RawEmployment {
  companyId: string;
  periodStart: string; // YYYY-MM
  periodEnd: string | null;
}
export interface RawExtraction {
  documentType: string;
  /** NAF/SSN/CURP normalizado. Solo se usa dentro del HMAC; nunca se persiste ni se devuelve. */
  workerId: string;
  employments: RawEmployment[];
}
export interface DocumentVerifier {
  extract(bytes: Uint8Array, mime: string, country: string): Promise<RawExtraction>;
}

export class InvalidDocumentError extends Error {}

const DOC_TYPE: Record<string, string> = {
  ES: "ES_VIDA_LABORAL",
  US: "US_W2",
  MX: "MX_IMSS_SEMANAS",
  AR: "AR_ANSES_HISTORIA",
  CO: "CO_PILA",
  DE: "DE_RENTENVERLAUF",
  GB: "GB_P60",
  PT: "PT_EXTRATO_SS",
};

/** Comprueba firma binaria real; no confiamos en Content-Type ni extensión. */
export function sniffMime(bytes: Uint8Array): "application/pdf" | "image/png" | "image/jpeg" | null {
  const b = bytes;
  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return "application/pdf";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  return null;
}

/**
 * MOCK: simula OCR/LLM de forma determinista a partir del SHA-256 del archivo.
 * El mismo documento produce siempre el mismo trabajador y los mismos empleos,
 * lo que permite probar el bloqueo de votos duplicados.
 */
export class MockVerifier implements DocumentVerifier {
  async extract(bytes: Uint8Array, _mime: string, country: string): Promise<RawExtraction> {
    const digest = createHash("sha256").update(bytes).digest();
    let seed = digest.readUInt32BE(0);
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };

    await new Promise((r) => setTimeout(r, 900 + Math.floor(rnd() * 600)));

    const pool = store.companiesByCountry(country);
    if (pool.length === 0) throw new InvalidDocumentError("No hay empleadores reconocibles para ese país");

    const n = Math.min(pool.length, 2 + Math.floor(rnd() * 3));
    const picked = [...pool].sort(() => rnd() - 0.5).slice(0, n);

    // Historia laboral hacia atrás desde hoy, sin solapes
    const now = new Date();
    let cursor = new Date(now.getFullYear(), now.getMonth(), 1);
    const employments: RawEmployment[] = picked.map((c, i) => {
      const months = 6 + Math.floor(rnd() * 70);
      const end = i === 0 && rnd() > 0.5 ? null : ym(cursor);
      const start = new Date(cursor.getFullYear(), cursor.getMonth() - months, 1);
      cursor = new Date(start.getFullYear(), start.getMonth() - 1 - Math.floor(rnd() * 4), 1);
      return { companyId: c.id, periodStart: ym(start), periodEnd: end };
    });

    return {
      documentType: DOC_TYPE[country] ?? "GENERIC_EMPLOYMENT_RECORD",
      workerId: `${country}${digest.subarray(4, 10).toString("hex").toUpperCase()}`,
      employments,
    };
  }
}

const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

export const verifier: DocumentVerifier = new MockVerifier();
