// Resolución de empleadores y emisión de tokens de voto, común a la lectura
// en el dispositivo (verify-record) y a la lectura con IA (verify-document).
import type postgres from "npm:postgres@3.4.5";
import { antiDuplicateHash, signToken, toHex } from "./crypto.ts";
import { tenureBucket } from "./http.ts";

export interface EmploymentIn {
  employerName: string;
  kind: string; // CCC, CIF, EIN…
  employerId: string;
  isic: string | null;
  start: string; // YYYY-MM
  end: string | null;
}

const mask = (id: string) => (id.length <= 4 ? "••••" : `${id.slice(0, 2)}${"•".repeat(Math.max(3, id.length - 4))}${id.slice(-2)}`);

export async function issueTokens(sql: postgres.Sql, country: string, workerId: string, list: EmploymentIn[], proof: "official_record" | "employer_document") {
  const pepper = Deno.env.get("VERIFY_PEPPER")!;
  const tokenSecret = Deno.env.get("VOTE_TOKEN_SECRET")!;
  const out = [];
  for (const e of list.slice(0, 40)) {
    const employerId = e.employerId.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    let company: { id: string; slug: string; display_name: string; sector_code: string } | undefined;
    try {
      [company] = await sql`
        select c.id, c.slug, c.display_name, c.sector_code from app.companies c
        where c.id = (select private.resolve_employer(${country}, ${e.kind}, ${employerId}, ${e.employerName}, ${e.isic}))`;
    } catch (err) {
      if ((err as { code?: string }).code === "P0002") continue; // persona física: no se publica
      throw err;
    }
    if (!company) continue;
    // El hash usa el identificador tal como figura en el documento: fusionar fichas no rompe el anti-duplicado
    const hash = await antiDuplicateHash(pepper, workerId, `${country}:${e.kind}:${employerId}`, e.start);
    const [{ used }] = await sql`select exists(select 1 from private.verified_hashes where hash = ${hash}) as used`;
    const tenure = tenureBucket(e.start, e.end);
    out.push({
      companyId: company.id,
      companyName: company.display_name,
      companySlug: company.slug,
      taxIdMasked: mask(employerId),
      country,
      sector: company.sector_code,
      periodStart: e.start,
      periodEnd: e.end,
      tenure,
      alreadyRated: used,
      voteToken: used ? null : await signToken(tokenSecret, {
        h: toHex(hash), c: company.id, t: tenure, y: e.end ? Number(e.end.slice(0, 4)) : null, p: proof,
      }),
    });
  }
  return out;
}
