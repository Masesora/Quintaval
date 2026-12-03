// Catálogos públicos (espejo de app.countries / app.sectors).
// Los nombres visibles se resuelven por idioma: países con Intl.DisplayNames,
// sectores y tipos de documento con los diccionarios de lib/i18n.

/** Países soportados. El orden define el orden en los filtros (España primero: mercado de lanzamiento). */
export const COUNTRY_CODES = ["ES", "PT", "MX", "AR", "CO", "US", "GB", "DE"] as const;
export type CountryCode = (typeof COUNTRY_CODES)[number];
export const LAUNCH_COUNTRY: CountryCode = "ES";

/** ISIC Rev.4 – secciones visibles en filtros. */
export const SECTOR_CODES = ["B", "C", "D", "F", "G", "H", "I", "J", "K", "M", "N", "P", "Q", "R"] as const;

export function flag(iso2: string): string {
  return iso2.toUpperCase().replace(/./g, (ch) => String.fromCodePoint(127397 + ch.charCodeAt(0)));
}
