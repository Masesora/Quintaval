import type { Dictionary } from "./dictionaries/es";
import es from "./dictionaries/es";
import en from "./dictionaries/en";
import type { Locale } from "./config";

export type { Dictionary };
export * from "./config";

const DICTIONARIES: Record<Locale, Dictionary> = { es, en };
export const getDictionary = (locale: Locale): Dictionary => DICTIONARIES[locale];

/** Interpolación "{clave}" segura (sin HTML). */
export function fmt(template: string, vars: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? String(vars[k]) : `{${k}}`));
}
