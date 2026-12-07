import type { PublicCompany } from "@/lib/domain";

/** Fila de app.public_companies (PostgREST devuelve numeric como string). Compartido cliente/servidor. */
export interface CompanyRow {
  id: string; slug: string; display_name: string; country_iso2: string; sector_code: string; votes_count: number;
  unlock_remaining: number; in_ranking?: boolean;
  avg_overall: number | string | null; bayes_score: number | string | null; updated_at: string;
  proof_work_email?: number; proof_official_record?: number; proof_employer_document?: number;
  unproven_count?: number; is_provisional?: boolean; trend_7d?: number | string | null;
}

export function mapCompany(r: CompanyRow): PublicCompany {
  const num = (v: unknown) => (v == null ? null : Number(v));
  return {
    id: r.id,
    slug: r.slug,
    name: r.display_name,
    country: r.country_iso2,
    sector: r.sector_code,
    votes: Number(r.votes_count),
    unlockRemaining: Number(r.unlock_remaining),
    inRanking: r.in_ranking ?? Number(r.unlock_remaining) === 0,
    overall: num(r.avg_overall),
    bayes: num(r.bayes_score),
    proofs: {
      workEmail: Number(r.proof_work_email ?? 0),
      officialRecord: Number(r.proof_official_record ?? 0),
      employerDocument: Number(r.proof_employer_document ?? 0),
      unproven: Number(r.unproven_count ?? 0),
    },
    trend: num(r.trend_7d),
    provisional: Boolean(r.is_provisional),
    updatedAt: r.updated_at,
  };
}

