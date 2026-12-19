import type { MetadataRoute } from "next";
import { LOCALES } from "@/lib/i18n";
import { getSitemapCompanies } from "@/lib/server/public-company";

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
export const revalidate = 3600;

/** Portada y fichas indexables (directorio completo y provisionales con votos), en cada idioma, con sus alternativas hreflang.
 *  Límite de Google: 50.000 URL por sitemap (25.000 fichas × 2 idiomas). Al superarlo, pasar a generateSitemaps. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const alt = (path: string) => ({ languages: Object.fromEntries(LOCALES.map((l) => [l, `${SITE}/${l}${path}`])) });
  const home = LOCALES.map((l) => ({ url: `${SITE}/${l}`, changeFrequency: "hourly" as const, priority: 1, alternates: alt("") }));
  const companies = (await getSitemapCompanies()).flatMap((c) =>
    LOCALES.map((l) => ({
      url: `${SITE}/${l}/empresa/${c.slug}`,
      lastModified: new Date(c.updatedAt),
      changeFrequency: "daily" as const,
      priority: 0.8,
      alternates: alt(`/empresa/${c.slug}`),
    })),
  );
  return [...home, ...companies];
}
