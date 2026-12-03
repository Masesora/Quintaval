// Dominio compartido cliente/servidor. Sin dependencias de Node.

/** Orden canónico de los 5 pilares. Etiquetas en lib/i18n/dictionaries. */
export const PILLARS = [
  { key: "compensation" },
  { key: "balance" },
  { key: "leadership" },
  { key: "culture" },
  { key: "growth" },
] as const;

export type PillarKey = (typeof PILLARS)[number]["key"];
export type PillarScores = Record<PillarKey, number>;
export type TenureBucket = "lt1" | "1to3" | "3to5" | "gt5";
export type RankingOrder = "best" | "worst";

/** Votos con prueba necesarios para entrar en el ranking general. La nota se ve desde el primero. */
export const MIN_PUBLIC_VOTES = 5;
/** Peso del prior en la media bayesiana. */
export const BAYES_PRIOR_VOTES = 10;

/** Datos públicos de una empresa. NUNCA incluye pilares (Give-to-Get: ver CompanyDetail). */
export interface PublicCompany {
  id: string;
  slug: string;
  name: string;
  country: string;
  sector: string;
  /** Votos con prueba de empleo (los que cuentan en la nota) */
  votes: number;
  /** Votos que faltan para entrar en el ranking (0 si ya está) */
  unlockRemaining: number;
  /** true con MIN_PUBLIC_VOTES votos o más */
  inRanking: boolean;
  /** Nota global; visible desde el primer voto con prueba. null sin votos. */
  overall: number | null;
  /** Puntuación bayesiana; solo para empresas del ranking */
  bayes: number | null;
  /** Reparto por tipo de prueba. unproven = votos guardados sin prueba, que no cuentan. */
  proofs: { workEmail: number; officialRecord: number; employerDocument: number; unproven: number };
  /** Ficha creada automáticamente (enlace o documento), pendiente de revisión */
  provisional: boolean;
  updatedAt: string;
}

export type ProofKind = "work_email" | "official_record" | "employer_document" | "none";
/** Por debajo de este nº de votos se avisa antes de votar: la nota podría reconocerse. */
export const LOW_VOTES_NOTICE = MIN_PUBLIC_VOTES;
/** La trayectoria abre en cola los empleos de los últimos 10 años. */
export const TRAJECTORY_YEARS = 10;

/** Desglose por pilares: solo para contribuyentes y empresas con al menos un voto. */
export interface CompanyDetail {
  /** true = hay datos pero la persona no ha contribuido (o su contribución caducó) */
  locked: boolean;
  scores: PillarScores | null;
}

export interface ExtractedEmployment {
  companyId: string;
  companyName: string;
  taxIdMasked: string;
  country: string;
  sector: string;
  periodStart: string; // YYYY-MM
  periodEnd: string | null; // null = vigente
  tenure: TenureBucket;
  alreadyRated: boolean;
  /** Token firmado y efímero (10 min) que autoriza UN voto. Contiene solo el hash HMAC. */
  voteToken: string | null;
  /** Ficha de la empresa (para enlazarla y avisar a excompañeros) */
  companySlug: string;
}

export interface VerificationResult {
  documentType: string;
  country: string;
  employments: ExtractedEmployment[];
  /** Prueba de destrucción: el documento no existe ya en memoria del servidor. */
  receipt: { processedInMs?: number; bytesWiped: number; stored: false };
}

export const ACCEPTED_MIME = ["application/pdf", "image/png", "image/jpeg"] as const;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export function isValidStep(n: number): boolean {
  return Number.isFinite(n) && n >= 1 && n <= 5 && Math.round(n * 2) === n * 2;
}
