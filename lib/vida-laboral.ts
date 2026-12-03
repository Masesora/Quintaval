/**
 * Lector del Informe de Vida Laboral (TGSS) a partir del texto del PDF, en el
 * propio dispositivo. Por patrones, sin IA. Devuelve solo lo imprescindible:
 * el número de afiliación (para la huella anti-duplicado), y por cada empleo
 * la razón social, el Código de Cuenta de Cotización y las fechas.
 *
 * Lo que no se devuelve no sale del móvil: nombre, DNI, domicilio, días
 * cotizados, grupos de cotización, etc.
 */
import { TRAJECTORY_YEARS } from "@/lib/domain";

export interface RecordEmployment {
  employerName: string;
  /** CCC sin espacios: provincia (2) + número (9) */
  ccc: string;
  start: string; // YYYY-MM
  end: string | null; // null = vigente
}

export interface ParsedRecord {
  workerId: string;
  employments: RecordEmployment[];
  /** Empleos anteriores a la ventana de la trayectoria (se pueden mostrar plegados) */
  older: RecordEmployment[];
}

export class RecordParseError extends Error {
  constructor(public reason: "not_record" | "no_worker" | "no_employments") { super(reason); }
}

const DATE = /\b(\d{2})[./-](\d{2})[./-](\d{4})\b/g;
// Régimen (4 cifras) opcional + provincia (2) + número (9): «0111 28 123456789» o «28123456789»
const CCC = /\b(?:\d{4}\s+)?(\d{2})\s?(\d{9})\b/;
const SKIP_EMPLOYER = /(SERVICIO PUBLICO DE EMPLEO|SEPE|PRESTACION|DESEMPLEO|INSTITUTO NACIONAL DE LA SEGURIDAD|INSS|CONVENIO ESPECIAL)/;
const HEADER = /(INFORME DE VIDA LABORAL|VIDA LABORAL|TESORER[IÍ]A GENERAL DE LA SEGURIDAD SOCIAL)/i;

const ym = (d: string, m: string, y: string) => `${y}-${m}`;
const flat = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toUpperCase();

function monthsBetween(a: string, b: string) {
  const [ay, am] = a.split("-").map(Number) as [number, number];
  const [by, bm] = b.split("-").map(Number) as [number, number];
  return (by - ay) * 12 + (bm - am);
}

/**
 * @param lines Líneas de texto del PDF en orden de lectura (una fila de la tabla por línea).
 * @param today Fecha de referencia para la ventana de 10 años (inyectable en pruebas).
 */
export function parseVidaLaboral(lines: string[], today = new Date()): ParsedRecord {
  const all = lines.join("\n");
  if (!HEADER.test(all)) throw new RecordParseError("not_record");

  const naf = all.match(/(?:N[uú]mero\s+de\s+(?:la\s+)?Seguridad\s+Social|N\.?\s?A\.?\s?F\.?|N[uú]m\.?\s+afiliaci[oó]n)[:\s]*([\d/\s-]{10,18})/i);
  const workerId = naf?.[1]?.replace(/\D/g, "") ?? "";
  if (workerId.length < 10 || workerId.length > 12) throw new RecordParseError("no_worker");

  const rows: RecordEmployment[] = [];
  for (const raw of lines) {
    const line = raw.replace(/\s+/g, " ").trim();
    const ccc = line.match(CCC);
    if (!ccc || ccc.index == null) continue;
    const dates = [...line.matchAll(DATE)];
    if (dates.length === 0) continue;
    const firstDate = dates[0]!.index!;
    const name = line.slice(ccc.index + ccc[0].length, firstDate).replace(/\s+/g, " ").trim();
    if (name.length < 2 || SKIP_EMPLOYER.test(flat(name))) continue;
    const [, d1, m1, y1] = dates[0]!;
    const baja = dates.length >= 3 ? dates[2]! : null;
    rows.push({
      employerName: name,
      ccc: `${ccc[1]}${ccc[2]}`,
      start: ym(d1!, m1!, y1!),
      end: baja ? ym(baja[1]!, baja[2]!, baja[3]!) : null,
    });
  }
  if (rows.length === 0) throw new RecordParseError("no_employments");

  // Une contratos consecutivos con el mismo CCC (hueco de 1 mes como máximo)
  rows.sort((a, b) => a.ccc.localeCompare(b.ccc) || a.start.localeCompare(b.start));
  const merged: RecordEmployment[] = [];
  for (const r of rows) {
    const prev = merged[merged.length - 1];
    if (prev && prev.ccc === r.ccc && prev.end !== null && monthsBetween(prev.end, r.start) <= 1) {
      prev.end = r.end === null || r.end > prev.end ? r.end : prev.end;
    } else {
      merged.push({ ...r });
    }
  }
  merged.sort((a, b) => (b.end ?? "9999").localeCompare(a.end ?? "9999") || b.start.localeCompare(a.start));

  const limit = `${today.getFullYear() - TRAJECTORY_YEARS}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  return {
    workerId,
    employments: merged.filter((e) => e.end === null || e.end >= limit),
    older: merged.filter((e) => e.end !== null && e.end < limit),
  };
}
