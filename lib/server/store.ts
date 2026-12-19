import "server-only";
import { EventEmitter } from "node:events";
import { createHash, randomUUID } from "node:crypto";
import {
  BAYES_PRIOR_VOTES,
  MIN_PUBLIC_VOTES,
  PILLARS,
  PROVEN_WEIGHT,
  UNPROVEN_WEIGHT,
  type CompanyDetail,
  type PillarChampion,
  type PillarKey,
  type PillarScores,
  type ProofKind,
  type PublicCompany,
  type RankingOrder,
  type TenureBucket,
} from "@/lib/domain";
import { SEED_COMPANIES } from "@/lib/data/demo-seed";
import type { LinkSignals } from "@/lib/link-parser";
import { looksLikePerson } from "@/lib/person";

/**
 * Repositorio en memoria del MODO DEMO. Replica el contrato de las migraciones 0001–0006:
 *   - nota ponderada: con prueba pesa PROVEN_WEIGHT, sin prueba UNPROVEN_WEIGHT (10 veces menos)
 *   - la nota se ve desde el primer voto; la Bolsa exige MIN_PUBLIC_VOTES votos
 *   - votos 'none' con email verificado (una huella por email y empresa) y token para añadir la prueba
 *   - ratings sin identidad; hashes anti-duplicado separados
 *   - fichas a partir de enlaces (dominio, LinkedIn, Maps); nunca de personas físicas
 */

export type StoreEvent = { type: "vote"; id: string; votes: number };

type Proofs = PublicCompany["proofs"];

interface CompanyRow {
  id: string;
  slug: string;
  name: string;
  taxId: string;
  country: string;
  sector: string;
  votes: number;
  /** Peso total y sumas ponderadas (peso × puntuación) */
  weight: number;
  sums: PillarScores;
  proofs: Proofs;
  /** Nota de hace 7 días (tendencia) */
  baseline: number | null;
  bayes: number | null;
  provisional: boolean;
  updatedAt: string;
}

interface UnprovenVote { companyId: string; scores: PillarScores }

export class DuplicateVoteError extends Error {
  constructor() {
    super("Ya existe un voto con esta prueba de empleo");
  }
}
export class NotFoundError extends Error {}

const zero = (): PillarScores => ({ compensation: 0, balance: 0, leadership: 0, culture: 0, growth: 0 });
const total = (s: PillarScores) => PILLARS.reduce((a, { key }) => a + s[key], 0);
const normalize = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
const normEmployer = (s: string) =>
  normalize(s).toUpperCase().replace(/[^A-Z0-9 ]/g, " ")
    .replace(/(\s+(S\s*A\s*U|S\s*L\s*U|S\s*A|S\s*L|S\s*M\s*E|SOCIEDAD ANONIMA|SOCIEDAD LIMITADA))+\s*$/g, "")
    .replace(/\s+/g, " ").trim();
const round2 = (n: number) => Math.round(n * 100) / 100;
const round4 = (n: number) => Math.round(n * 10000) / 10000;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const slugify = (s: string) => normalize(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clampStep = (n: number) => Math.min(5, Math.max(1, Math.round(n * 2) / 2));

/** Similitud por trigramas (como pg_trgm), para emparejar nombres. */
function similarity(a: string, b: string) {
  const grams = (s: string) => {
    const set = new Set<string>();
    for (const w of s.toLowerCase().split(/\s+/).filter(Boolean)) {
      const p = `  ${w} `;
      for (let i = 0; i < p.length - 2; i++) set.add(p.slice(i, i + 3));
    }
    return set;
  };
  const A = grams(a);
  const B = grams(b);
  let common = 0;
  for (const g of A) if (B.has(g)) common++;
  return A.size + B.size === 0 ? 0 : common / (A.size + B.size - common);
}

class Store {
  readonly events = new EventEmitter();
  private companies = new Map<string, CompanyRow>();
  private bySlug = new Map<string, string>();
  /** "KIND:valor" → empresa (DOMAIN, LINKEDIN, GMAPS, CCC, ALIAS) */
  private identifiers = new Map<string, string>();
  /** Dominios verificados para la prueba por email corporativo */
  private verifiedDomains = new Map<string, string>();
  private verifiedHashes = new Set<string>();
  private unproven = new Map<string, UnprovenVote>();
  private globalMean = 3;
  private ratingsCount = 0;

  constructor() {
    this.events.setMaxListeners(1000);
    const rnd = mulberry32(20261203);
    // QUINTAVAL_DEMO_SEED=launch → simula el arranque: ninguna empresa en el ranking todavía
    const launch = process.env.QUINTAVAL_DEMO_SEED === "launch";
    for (const s0 of SEED_COMPANIES) {
      const s = launch ? { ...s0, votes: s0.votes % MIN_PUBLIC_VOTES } : s0;
      const row = this.insertCompany({ name: s.name, taxId: s.taxId, country: s.country, sector: s.sector, provisional: false });
      // Dominio ficticio (.example, reservado): permite probar la prueba por email en la demo
      const domain = `${slugify(s.name).replace(/-/g, "")}.example`;
      this.identifiers.set(`DOMAIN:${domain}`, row.id);
      this.verifiedDomains.set(domain, row.id);
      for (let i = 0; i < s.votes; i++) {
        const scores = zero();
        for (const { key } of PILLARS) scores[key] = clampStep(s.profile[key] + (rnd() + rnd() + rnd() - 1.5) * 1.6);
        this.count(row, scores, i % 4 === 3 ? "none" : i % 3 === 0 ? "work_email" : "official_record");
      }
      // Tendencia ficticia: nota de hace 7 días = actual ± hasta 0,3
      const now = this.overallOf(row);
      row.baseline = now == null ? null : Math.min(5, Math.max(1, Math.round((now - (rnd() - 0.45) * 0.6) * 100) / 100));
    }
    this.refreshBayes();
  }

  private insertCompany(c: { name: string; taxId: string; country: string; sector: string; provisional: boolean }): CompanyRow {
    const id = randomUUID();
    let slug = `${c.country.toLowerCase()}-${slugify(c.provisional ? normEmployer(c.name) : c.name)}`;
    if (this.bySlug.has(slug)) slug = `${slug}-${sha(c.taxId).slice(0, 6)}`;
    const row: CompanyRow = {
      id, slug, name: c.name, taxId: c.taxId, country: c.country, sector: c.sector,
      votes: 0, weight: 0, sums: zero(), proofs: { workEmail: 0, officialRecord: 0, employerDocument: 0, unproven: 0 },
      baseline: null, bayes: null, provisional: c.provisional, updatedAt: new Date().toISOString(),
    };
    this.companies.set(id, row);
    this.bySlug.set(slug, id);
    return row;
  }

  // ---- lectura -----------------------------------------------------------

  private overallOf(c: CompanyRow): number | null {
    return c.weight > 0 ? round2(total(c.sums) / (5 * c.weight)) : null;
  }

  private toPublic(c: CompanyRow): PublicCompany {
    const inRanking = c.votes >= MIN_PUBLIC_VOTES;
    const overall = this.overallOf(c);
    return {
      id: c.id,
      slug: c.slug,
      name: c.name,
      country: c.country,
      sector: c.sector,
      votes: c.votes,
      unlockRemaining: Math.max(0, MIN_PUBLIC_VOTES - c.votes),
      inRanking,
      overall,
      bayes: inRanking ? c.bayes : null,
      proofs: { ...c.proofs },
      trend: overall != null && c.baseline != null ? Math.round((overall - c.baseline) * 100) / 100 : null,
      provisional: c.provisional,
      updatedAt: c.updatedAt,
    };
  }

  ranking(opts: { country?: string; sector?: string; q?: string; order: RankingOrder; limit: number }): PublicCompany[] {
    const q = opts.q ? normalize(opts.q) : "";
    const rows = [...this.companies.values()]
      .filter((c) => !opts.country || c.country === opts.country)
      .filter((c) => !opts.sector || c.sector.startsWith(opts.sector))
      .filter((c) => !q || normalize(c.name).includes(q) || c.taxId.toLowerCase() === q)
      .map((c) => this.toPublic(c));
    const ranked = rows.filter((c) => c.inRanking);
    const sign = opts.order === "worst" ? 1 : -1;
    ranked.sort((a, b) => sign * ((a.bayes ?? 0) - (b.bayes ?? 0)) || b.votes - a.votes);
    const out = q ? [...ranked, ...rows.filter((c) => !c.inRanking).sort((a, b) => b.votes - a.votes)] : ranked;
    return out.slice(0, opts.limit);
  }

  unlockCandidates(country: string | undefined, limit: number): PublicCompany[] {
    return [...this.companies.values()]
      .filter((c) => c.votes < MIN_PUBLIC_VOTES && !c.provisional && (!country || c.country === country))
      .sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name))
      .slice(0, limit)
      .map((c) => this.toPublic(c));
  }

  /** Fichas indexables para el sitemap: todo el directorio y las provisionales con algún voto. */
  sitemap(limit = 50000): { slug: string; updatedAt: string }[] {
    return [...this.companies.values()].filter((c) => c.votes > 0 || !c.provisional)
      .sort((a, b) => b.votes - a.votes).slice(0, limit)
      .map((c) => ({ slug: c.slug, updatedAt: c.updatedAt }));
  }

  getBySlug(slug: string): PublicCompany | null {
    const id = this.bySlug.get(slug);
    const c = id ? this.companies.get(id) : undefined;
    return c ? this.toPublic(c) : null;
  }

  /** Pilares. La ruta API decide `isContributor` a partir de la cookie firmada. */
  detail(slug: string, isContributor: boolean): CompanyDetail | null {
    const id = this.bySlug.get(slug);
    const c = id ? this.companies.get(id) : undefined;
    if (!c) return null;
    if (c.votes === 0) return { locked: false, scores: null };
    if (!isContributor) return { locked: true, scores: null };
    return {
      locked: false,
      scores: Object.fromEntries(PILLARS.map(({ key }) => [key, round2(c.sums[key] / c.weight)])) as PillarScores,
    };
  }

  /**
   * Pilar en el que destaca una empresa (para su etiqueta). Solo con los votos
   * mínimos de la Bolsa, igual que «Mejor posicionadas». El resto sigue siendo Give-to-Get.
   */
  bestPillar(slug: string): { pillar: PillarKey; value: number } | null {
    const c = [...this.companies.values()].find((x) => x.slug === slug);
    if (!c || c.votes < MIN_PUBLIC_VOTES || c.weight <= 0) return null;
    let best: { pillar: PillarKey; value: number } | null = null;
    for (const { key } of PILLARS) {
      const v = round2(c.sums[key] / c.weight);
      if (!best || v > best.value) best = { pillar: key, value: v };
    }
    return best;
  }

  /** Campeonas por pilar entre las empresas de la Bolsa (de un país o de todos). */
  champions(country?: string): PillarChampion[] {
    const pool = [...this.companies.values()].filter((c) => c.votes >= MIN_PUBLIC_VOTES && (!country || c.country === country));
    const out: PillarChampion[] = [];
    for (const { key } of PILLARS) {
      let best: CompanyRow | null = null;
      for (const c of pool) {
        const v = c.sums[key] / c.weight;
        const bv = best ? best.sums[key] / best.weight : -1;
        if (v > bv || (v === bv && best && c.votes > best.votes)) best = c;
      }
      if (best) out.push({ pillar: key, company: { slug: best.slug, name: best.name, country: best.country }, value: round2(best.sums[key] / best.weight) });
    }
    return out;
  }

  rankOf(companyId: string): { global: number; country: number } | null {
    const c = this.companies.get(companyId);
    if (!c || c.votes < MIN_PUBLIC_VOTES || c.bayes == null) return null;
    const pub = [...this.companies.values()].filter((x) => x.votes >= MIN_PUBLIC_VOTES && x.bayes != null);
    return {
      global: pub.filter((x) => x.bayes! > c.bayes!).length + 1,
      country: pub.filter((x) => x.country === c.country && x.bayes! > c.bayes!).length + 1,
    };
  }

  stats() {
    const ranked = [...this.companies.values()].filter((c) => c.votes >= MIN_PUBLIC_VOTES).length;
    return { companies: ranked, votes: this.ratingsCount };
  }

  companiesByCountry(country: string): CompanyRow[] {
    return [...this.companies.values()].filter((c) => c.country === country && !c.provisional);
  }

  getCompany(id: string): CompanyRow | undefined {
    return this.companies.get(id);
  }

  idBySlug(slug: string): string | undefined {
    return this.bySlug.get(slug);
  }

  hasHash(hash: string): boolean {
    return this.verifiedHashes.has(hash);
  }

  /** Dominios verificados de una empresa (prueba por email corporativo). */
  emailDomains(companyId: string): string[] {
    return [...this.verifiedDomains].filter(([, id]) => id === companyId).map(([d]) => d);
  }

  // ---- resolución de empresas ---------------------------------------------

  /** Igual que private.resolve_company_from_link. */
  resolveLink(s: LinkSignals): { status: "found" | "created" | "person" | "invalid"; company: PublicCompany | null } {
    const country = s.country ?? "ES";
    const keys = [s.domain && `DOMAIN:${s.domain}`, s.linkedin && `LINKEDIN:${s.linkedin}`, s.gmaps && `GMAPS:${s.gmaps}`]
      .filter(Boolean) as string[];
    let id = keys.map((k) => this.identifiers.get(k)).find(Boolean);
    const name = s.name ? normEmployer(s.name) : "";

    if (!id && name) {
      let best: [string, number] | null = null;
      for (const c of this.companies.values()) {
        if (c.country !== country) continue;
        const sim = similarity(normEmployer(c.name), name);
        if (!best || sim > best[1]) best = [c.id, sim];
      }
      if (best && best[1] >= 0.85) id = best[0];
    }

    let status: "found" | "created" = "found";
    if (!id) {
      if (!name || !s.name) return { status: "invalid", company: null };
      if (looksLikePerson(s.name)) return { status: "person", company: null };
      id = this.insertCompany({
        name: s.name.trim(), taxId: `LINK:${sha(keys[0] ?? name).slice(0, 16)}`, country, sector: "S", provisional: true,
      }).id;
      status = "created";
    }
    for (const k of keys) if (!this.identifiers.has(k)) this.identifiers.set(k, id);
    return { status, company: this.toPublic(this.companies.get(id)!) };
  }

  /** Igual que private.resolve_employer: CCC conocido, nombre parecido o ficha provisional. */
  resolveEmployer(country: string, ccc: string, employerName: string): CompanyRow | null {
    const known = this.identifiers.get(`CCC:${country}:${ccc}`);
    if (known) return this.companies.get(known) ?? null;
    const name = normEmployer(employerName);
    let best: [CompanyRow, number] | null = null;
    for (const c of this.companies.values()) {
      if (c.country !== country) continue;
      const sim = similarity(normEmployer(c.name), name);
      if (!best || sim > best[1]) best = [c, sim];
    }
    let row = best && best[1] >= 0.85 ? best[0] : null;
    if (!row) {
      if (looksLikePerson(employerName)) return null;
      row = this.insertCompany({ name: employerName, taxId: `CCC:${ccc}`, country, sector: "S", provisional: true });
    }
    this.identifiers.set(`CCC:${country}:${ccc}`, row.id);
    return row;
  }

  // ---- escritura -----------------------------------------------------------

  submitRating(input: {
    hash: string | null; companyId: string; scores: PillarScores; tenure: TenureBucket; endYear: number | null;
    proof: ProofKind; upgradeToken?: string | null;
  }): PublicCompany {
    const company = this.companies.get(input.companyId);
    if (!company) throw new NotFoundError("Empresa no encontrada");
    if (!input.hash) throw new Error("hash required");
    if (this.verifiedHashes.has(input.hash)) throw new DuplicateVoteError();
    if (input.proof === "none") {
      if (!input.upgradeToken) throw new Error("upgrade token required");
      this.verifiedHashes.add(input.hash);
      this.unproven.set(sha(input.upgradeToken), { companyId: company.id, scores: input.scores });
      this.count(company, input.scores, "none");
      this.refreshBayes();
      this.events.emit("event", { type: "vote", id: company.id, votes: company.votes } satisfies StoreEvent);
      return this.toPublic(company);
    }
    if (!input.hash) throw new Error("hash required");
    if (this.verifiedHashes.has(input.hash)) throw new DuplicateVoteError();
    this.verifiedHashes.add(input.hash);
    this.count(company, input.scores, input.proof);
    this.refreshBayes();
    this.events.emit("event", { type: "vote", id: company.id, votes: company.votes } satisfies StoreEvent);
    return this.toPublic(company);
  }

  /** Un voto sin prueba recibe su prueba (igual que private.upgrade_rating). */
  upgradeRating(upgradeToken: string, companyId: string, hash: string, proof: Exclude<ProofKind, "none">): PublicCompany | null {
    const key = sha(upgradeToken);
    const v = this.unproven.get(key);
    if (!v || v.companyId !== companyId) return null;
    if (this.verifiedHashes.has(hash)) throw new DuplicateVoteError();
    const company = this.companies.get(companyId)!;
    this.unproven.delete(key);
    this.verifiedHashes.add(hash);
    this.uncount(company, v.scores);
    this.count(company, v.scores, proof);
    this.refreshBayes();
    this.events.emit("event", { type: "vote", id: company.id, votes: company.votes } satisfies StoreEvent);
    return this.toPublic(company);
  }

  private count(c: CompanyRow, scores: PillarScores, proof: ProofKind) {
    const w = proof === "none" ? UNPROVEN_WEIGHT : PROVEN_WEIGHT;
    c.votes += 1;
    c.weight = round4(c.weight + w);
    for (const { key } of PILLARS) c.sums[key] = round4(c.sums[key] + w * scores[key]);
    if (proof === "work_email") c.proofs.workEmail += 1;
    else if (proof === "official_record") c.proofs.officialRecord += 1;
    else if (proof === "employer_document") c.proofs.employerDocument += 1;
    else c.proofs.unproven += 1;
    c.updatedAt = new Date().toISOString();
    this.ratingsCount += 1;
  }

  /** Retira un voto sin prueba (antes de volver a contarlo con su prueba). */
  private uncount(c: CompanyRow, scores: PillarScores) {
    c.votes -= 1;
    c.weight = round4(c.weight - UNPROVEN_WEIGHT);
    for (const { key } of PILLARS) c.sums[key] = round4(c.sums[key] - UNPROVEN_WEIGHT * scores[key]);
    c.proofs.unproven -= 1;
    this.ratingsCount -= 1;
  }

  private refreshBayes() {
    let sum = 0;
    let n = 0;
    for (const c of this.companies.values()) {
      sum += total(c.sums) / 5;
      n += c.weight;
    }
    this.globalMean = n ? sum / n : 3;
    for (const c of this.companies.values()) {
      c.bayes = c.weight > 0
        ? Math.round(((this.globalMean * BAYES_PRIOR_VOTES + total(c.sums) / 5) / (BAYES_PRIOR_VOTES + c.weight)) * 1000) / 1000
        : null;
    }
  }
}

const g = globalThis as unknown as { __quintavalStore?: Store };
export const store: Store = (g.__quintavalStore ??= new Store());
