// Supabase Edge Function · verify-document  (Quintaval)
// El documento NUNCA toca disco ni Storage: llega en el body, se envía al LLM
// de visión como base64 en memoria, se sobrescribe con ceros y se descarta.
//
// Vía de ÚLTIMO RECURSO (fotos y documentos de otros países). El navegador tapa
// antes todo salvo cabecera, número de afiliación y filas de empresa y fechas.
// Desactivada salvo ENABLE_DOCUMENT_PROOF=true (pendiente de la consulta legal).
//
// Secrets: ANTHROPIC_API_KEY, VERIFY_PEPPER, VOTE_TOKEN_SECRET, ALLOWED_ORIGINS
// (SUPABASE_URL, SUPABASE_ANON_KEY y SUPABASE_DB_URL los inyecta Supabase)
import postgres from "npm:postgres@3.4.5";
import { documentProofEnabled, sessionUser } from "../_shared/auth.ts";
import { issueTokens } from "../_shared/employments.ts";
import { fail, json, preflight } from "../_shared/http.ts";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 3 });
const MAX = 10 * 1024 * 1024;
const MODEL = Deno.env.get("VERIFIER_MODEL") ?? "claude-sonnet-5-5";

const SYSTEM = `Eres un extractor de historiales laborales oficiales. Devuelve SOLO JSON válido, sin texto adicional:
{"is_official_record":bool,"document_type":string,"country_iso2":string,"worker_id":string,
 "employments":[{"employer_name":string,"employer_id_kind":"CCC"|"CIF"|"EIN"|"RFC"|"CUIT"|"NIT"|"NIPC"|"UTR"|"STNR",
 "employer_id":string,"isic_section":"A".."U","period_start":"YYYY-MM","period_end":"YYYY-MM"|null}]}
- worker_id: número de afiliación (NAF) / SSN / CURP tal como aparece. No devuelvas nombres de persona, direcciones ni salarios.
- employer_name: la razón social exactamente como figura en el documento.
- employer_id: el identificador del empleador que figura en el documento. En el Informe de Vida Laboral español es el
  Código de Cuenta de Cotización (employer_id_kind "CCC"). No inventes un CIF si no aparece.
- isic_section: sección ISIC Rev.4 más probable según la actividad de la empresa.
- Si el documento no es un informe oficial o presenta signos de manipulación, is_official_record=false.
- Une contratos consecutivos con el mismo empleador (mismo employer_id) sin interrupción en un único periodo.`;

type Extraction = {
  is_official_record: boolean; document_type: string; country_iso2: string; worker_id: string;
  employments: {
    employer_name: string; employer_id_kind: string; employer_id: string;
    isic_section: string; period_start: string; period_end: string | null;
  }[];
};

const YM = /^\d{4}-(0[1-9]|1[0-2])$/;
const ID_KINDS = new Set(["CCC", "CIF", "EIN", "RFC", "CUIT", "NIT", "NIPC", "UTR", "STNR"]);

Deno.serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;
  if (req.method !== "POST") return fail(req, "bad_request", 405);
  // Nómina y otros documentos descartados (20/12): solo vida laboral. Se reactiva con ENABLE_EMPLOYER_DOCUMENT=true.
  if (!documentProofEnabled() || Deno.env.get("ENABLE_EMPLOYER_DOCUMENT") !== "true") return fail(req, "proof_disabled", 403);

  // 1) Sesión (Magic Link). La identidad solo se usa para rate-limit; nunca toca el voto.
  const user = await sessionUser(req);
  if (!user) return fail(req, "unauthenticated", 401);

  const [{ attempts }] = await sql`
    insert into private.verification_attempts (user_id, attempts) values (${user.id}, 1)
    on conflict (user_id, day) do update set attempts = private.verification_attempts.attempts + 1
    returning attempts`;
  if (attempts > 10) return fail(req, "rate_limited", 429);

  // 2) Documento en memoria
  const t0 = performance.now();
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const hintCountry = String(form?.get("country") ?? "").toUpperCase();
  if (!(file instanceof File) || file.size === 0) return fail(req, "bad_request", 400);
  if (file.size > MAX) return fail(req, "file_too_large", 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const bytesWiped = bytes.byteLength;

  try {
    const mime = sniff(bytes);
    if (!mime) return fail(req, "unsupported_file", 415);

    // 3) Extracción con LLM de visión (activar retención cero de datos con el proveedor)
    let b64 = encodeBase64(bytes);
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": Deno.env.get("ANTHROPIC_API_KEY")!,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 2000,
        system: SYSTEM,
        messages: [{
          role: "user",
          content: [
            mime === "application/pdf"
              ? { type: "document", source: { type: "base64", media_type: mime, data: b64 } }
              : { type: "image", source: { type: "base64", media_type: mime, data: b64 } },
            { type: "text", text: `País declarado por el usuario: ${hintCountry || "desconocido"}. Extrae el historial laboral.` },
          ],
        }],
      }),
    });
    b64 = "";
    if (!res.ok) {
      console.error("[verify] LLM status", res.status); // nunca el contenido
      return fail(req, "internal", 502);
    }
    const out = await res.json();
    const raw = String(out.content?.[0]?.text ?? "").replace(/^```(?:json)?\s*|\s*```$/g, "");
    let ex: Extraction;
    try { ex = JSON.parse(raw); } catch { return fail(req, "invalid_document", 422); }
    if (!ex.is_official_record || !ex.worker_id || !Array.isArray(ex.employments) || ex.employments.length === 0) {
      return fail(req, "invalid_document", 422);
    }

    const country = String(ex.country_iso2 ?? "").toUpperCase();
    const [known] = await sql`select 1 from app.countries where iso2 = ${country} and is_active`;
    if (!known) return fail(req, "invalid_document", 422, "País no soportado");

    // 4) Normalizar empresas y emitir tokens de voto
    const list = ex.employments.slice(0, 30).flatMap((e) => {
      const kind = String(e.employer_id_kind ?? "").toUpperCase();
      const employerId = String(e.employer_id ?? "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
      if (!ID_KINDS.has(kind) || !employerId || !e.employer_name || !YM.test(e.period_start) || (e.period_end && !YM.test(e.period_end))) return [];
      return [{ employerName: e.employer_name, kind, employerId, isic: e.isic_section ?? null, start: e.period_start, end: e.period_end ?? null }];
    });
    const employments = await issueTokens(sql, country, ex.worker_id, list, "official_record");
    if (employments.length === 0) return fail(req, "invalid_document", 422);

    // Give-to-Get: cualquier prueba válida. Sin empresa, precisión de mes.
    await sql`select private.mark_contributor(${user.id})`;

    return json(req, {
      documentType: ex.document_type,
      country,
      employments,
      receipt: { processedInMs: Math.round(performance.now() - t0), bytesWiped, stored: false },
    });
  } catch (err) {
    console.error("[verify]", err instanceof Error ? err.name : "unknown");
    return fail(req, "internal", 500);
  } finally {
    bytes.fill(0);
  }
});

function sniff(b: Uint8Array) {
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return "application/pdf";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  return null;
}
function encodeBase64(b: Uint8Array) {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
