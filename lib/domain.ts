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

/** Votos (con o sin prueba) necesarios para entrar en la Bolsa. La nota se ve desde el primero. */
export const MIN_PUBLIC_VOTES = 5;
/**
 * Nota ponderada: un voto con prueba (email del trabajo o documento) pesa 1;
 * uno sin prueba (solo email verificado) pesa 0,1. La prueba vale 10 veces más.
 */
export const PROVEN_WEIGHT = 1;
export const UNPROVEN_WEIGHT = 0.1;
/** Peso del prior en la media bayesiana. */
export const BAYES_PRIOR_VOTES = 10;

/** Datos públicos de una empresa. NUNCA incluye pilares (Give-to-Get: ver CompanyDetail). */
export interface PublicCompany {
  id: string;
  slug: string;
  name: string;
  country: string;
  sector: string;
  /** Todos los votos (con y sin prueba) */
  votes: number;
  /** Votos que faltan para entrar en el ranking (0 si ya está) */
  unlockRemaining: number;
  /** true con MIN_PUBLIC_VOTES votos o más */
  inRanking: boolean;
  /** Nota global; visible desde el primer voto con prueba. null sin votos. */
  overall: number | null;
  /** Puntuación bayesiana; solo para empresas del ranking */
  bayes: number | null;
  /** Reparto por tipo de prueba. unproven = votos sin prueba (pesan UNPROVEN_WEIGHT). */
  proofs: { workEmail: number; officialRecord: number; employerDocument: number; unproven: number };
  /** Variación de la nota en los últimos 7 días (null si no hay histórico) */
  trend: number | null;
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
  /** «Lo que destacas»: % ponderado de votos que marca cada insignia (0–100). null con menos de 5 votos. */
  highlights?: Record<string, number> | null;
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

/** Parte del peso de la nota que viene de votos con prueba (0–1). */
export function provenShare(p: PublicCompany["proofs"]): number {
  const proven = (p.workEmail + p.officialRecord + p.employerDocument) * PROVEN_WEIGHT;
  const total = proven + p.unproven * UNPROVEN_WEIGHT;
  return total > 0 ? proven / total : 0;
}

/** Mejor empresa de cada pilar (Campeonas por pilar). Solo revela el pilar que lidera. */
export interface PillarChampion {
  pillar: PillarKey;
  /** logo: solo si la empresa ha reclamado su ficha y lo ha subido (perfil de empresa) */
  company: { slug: string; name: string; country: string; logo?: string | null };
  value: number;
}
