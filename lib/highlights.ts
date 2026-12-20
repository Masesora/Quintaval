// «Lo que destacas»: insignias en positivo que la persona marca al votar (opcional).
// No cambian la nota: forman el perfil de la empresa. Se publica el porcentaje de votos
// (ponderado como la nota) que marca cada una, solo con MIN_HIGHLIGHT_VOTES votos o más.
// Los códigos son estables: los textos viven en lib/i18n/dictionaries (highlights).
// La lista debe coincidir con private.highlight_codes() (migración 0016).
import type { PillarKey } from "@/lib/domain";

export const HIGHLIGHTS: Record<PillarKey, readonly string[]> = {
  compensation: ["r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8"],
  balance: ["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8"],
  leadership: ["l1", "l2", "l3", "l4", "l5", "l6", "l7", "l8"],
  culture: ["u1", "u2", "u3", "u4", "u5", "u6", "u7", "u8"],
  growth: ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8"],
};
export const HIGHLIGHT_CODES = Object.values(HIGHLIGHTS).flat();
export const MIN_HIGHLIGHT_VOTES = 5;
