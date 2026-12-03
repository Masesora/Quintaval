// MODO DEMO. EMPRESAS FICTICIAS: cualquier parecido con empresas reales es casual.
// Regla: el modo demo NUNCA usa empresas reales. El directorio real vive en
// supabase/seed/companies_es.csv y solo se carga en Supabase, con 0 votos.

import type { PillarKey } from "@/lib/domain";

export interface SeedCompany {
  name: string;
  taxId: string;
  country: string;
  sector: string;
  /** Perfil medio por pilar (1–5) que genera votos sintéticos. */
  profile: Record<PillarKey, number>;
  votes: number;
}

const p = (compensation: number, balance: number, leadership: number, culture: number, growth: number) =>
  ({ compensation, balance, leadership, culture, growth });

/** Lanzamiento: España (≈ 75 % de la semilla). El resto demuestra la arquitectura global. */
export const SEED_COMPANIES: SeedCompany[] = [
  // ── España ──────────────────────────────────────────────────────────────
  { name: "Brisa Software", taxId: "B10000002", country: "ES", sector: "J", profile: p(4.2, 4.5, 4.1, 4.6, 4.4), votes: 88 },
  { name: "Estudio Trama", taxId: "B10000008", country: "ES", sector: "M", profile: p(3.6, 4.0, 4.3, 4.4, 4.1), votes: 23 },
  { name: "Banca Lumen", taxId: "A10000006", country: "ES", sector: "K", profile: p(4.3, 3.2, 3.5, 3.4, 4.0), votes: 175 },
  { name: "Acero Ibérico", taxId: "A10000010", country: "ES", sector: "C", profile: p(3.8, 3.0, 2.7, 3.2, 3.3), votes: 96 },
  { name: "Colegio Horizonte", taxId: "R10000009", country: "ES", sector: "P", profile: p(2.9, 3.9, 3.6, 4.2, 3.2), votes: 34 },
  { name: "Clínica Mediterránea", taxId: "B10000004", country: "ES", sector: "Q", profile: p(2.7, 2.2, 3.2, 3.9, 3.3), votes: 47 },
  { name: "Norte Logística", taxId: "B10000001", country: "ES", sector: "H", profile: p(3.1, 2.4, 2.8, 3.4, 2.9), votes: 142 },
  { name: "Constructora Albar", taxId: "A10000003", country: "ES", sector: "F", profile: p(3.3, 2.1, 2.6, 3.0, 2.8), votes: 61 },
  { name: "Hoteles Faro", taxId: "A10000005", country: "ES", sector: "I", profile: p(2.3, 1.8, 2.5, 3.1, 2.4), votes: 203 },
  { name: "Retail Ámbar", taxId: "A10000007", country: "ES", sector: "G", profile: p(2.5, 2.6, 2.9, 3.3, 2.7), votes: 320 },
  { name: "Levante Energía Solar", taxId: "B10000011", country: "ES", sector: "C", profile: p(3.9, 3.8, 3.7, 4.0, 4.2), votes: 58 },
  { name: "Ingeniería Cierzo", taxId: "B10000012", country: "ES", sector: "M", profile: p(3.5, 3.4, 3.9, 3.8, 3.9), votes: 41 },
  { name: "Seguros Atalaya", taxId: "A10000013", country: "ES", sector: "K", profile: p(3.7, 3.6, 3.1, 3.3, 3.4), votes: 112 },
  { name: "Telecom Puerta del Sol", taxId: "A10000014", country: "ES", sector: "J", profile: p(3.6, 2.9, 2.7, 2.9, 3.2), votes: 264 },
  { name: "Residencias Alba", taxId: "B10000015", country: "ES", sector: "Q", profile: p(2.1, 2.0, 2.3, 3.5, 2.2), votes: 77 },
  { name: "Grupo Restauración Brasa", taxId: "B10000016", country: "ES", sector: "I", profile: p(2.4, 2.2, 3.0, 3.6, 2.6), votes: 129 },
  { name: "Universidad Privada Nébula", taxId: "G10000017", country: "ES", sector: "P", profile: p(3.2, 3.8, 3.0, 3.5, 3.6), votes: 52 },
  { name: "Distribuciones Tajo", taxId: "B10000018", country: "ES", sector: "G", profile: p(2.9, 3.0, 3.2, 3.4, 2.9), votes: 66 },
  { name: "Obras y Reformas Mirador", taxId: "B10000019", country: "ES", sector: "F", profile: p(3.0, 2.6, 3.3, 3.7, 3.0), votes: 19 },
  { name: "Agencia Creativa Lienzo", taxId: "B10000020", country: "ES", sector: "M", profile: p(2.8, 2.4, 3.4, 4.1, 3.5), votes: 27 },
  { name: "Call Center Meridiano", taxId: "B10000021", country: "ES", sector: "N", profile: p(1.9, 2.3, 2.1, 2.6, 1.9), votes: 188 },
  { name: "Museo y Ocio Atlántida", taxId: "G10000022", country: "ES", sector: "R", profile: p(2.7, 3.5, 3.4, 4.1, 2.9), votes: 21 },
  { name: "Pequeña Startup Nueva", taxId: "B10000025", country: "ES", sector: "J", profile: p(4.8, 4.9, 4.7, 4.9, 4.8), votes: 3 },
  { name: "Taller Creativo Norte", taxId: "B10000026", country: "ES", sector: "M", profile: p(3.5, 3.9, 3.8, 4.2, 3.6), votes: 1 },
  { name: "Logística Express Sur", taxId: "B10000027", country: "ES", sector: "H", profile: p(2.6, 2.2, 2.9, 3.1, 2.7), votes: 4 },
  { name: "Clínica Dental Ribera", taxId: "B10000028", country: "ES", sector: "Q", profile: p(3.2, 3.6, 3.4, 3.9, 3.0), votes: 0 },

  // ── Resto del mundo (arquitectura global) ───────────────────────────────
  { name: "Tejo Digital", taxId: "PT500000031", country: "PT", sector: "J", profile: p(3.4, 4.1, 3.9, 4.3, 3.9), votes: 44 },
  { name: "Grupo Tecali", taxId: "GTE100101AB1", country: "MX", sector: "C", profile: p(3.0, 2.6, 2.9, 3.6, 3.1), votes: 120 },
  { name: "Fintech Quetzal", taxId: "FQU100101AB3", country: "MX", sector: "K", profile: p(4.0, 3.9, 3.8, 4.3, 4.4), votes: 52 },
  { name: "Andina Datos", taxId: "30710000017", country: "AR", sector: "J", profile: p(3.4, 4.1, 3.9, 4.5, 4.0), votes: 39 },
  { name: "Medellín Salud", taxId: "900100020", country: "CO", sector: "Q", profile: p(2.9, 2.4, 3.0, 3.7, 3.1), votes: 57 },
  { name: "Northwind Cloud", taxId: "841000011", country: "US", sector: "J", profile: p(4.6, 3.1, 3.7, 3.6, 4.5), votes: 412 },
  { name: "Thames Advisory", taxId: "GB100000023", country: "GB", sector: "M", profile: p(4.2, 2.3, 3.2, 3.1, 4.0), votes: 98 },
  { name: "Rheinwerk Maschinen", taxId: "DE100000021", country: "DE", sector: "C", profile: p(4.1, 4.2, 3.6, 3.7, 3.8), votes: 140 },
];
