import { Suspense } from "react";
import type { Metadata } from "next";
import { fmt, getDictionary, isLocale, LOCALES } from "@/lib/i18n";
import Link from "next/link";
import { getPublicCompany, getRelated } from "@/lib/server/public-company";
import { flag } from "@/lib/data/catalog";
import { AppShell } from "@/components/app-shell";
import { CompanyView } from "@/components/company-view";
import { JobOffers } from "@/components/job-offers";

export const dynamic = "force-dynamic";

const score = (v: number, locale: string) => v.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export async function generateMetadata(
  { params }: { params: Promise<{ locale: string; slug: string }> },
): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const t = getDictionary(locale);
  const r = await getPublicCompany(slug);
  if (!r) return { title: t.meta.title, robots: { index: false } };
  const c = r.company;
  const description = c.overall != null
    ? fmt(t.company.metaWithScore, { name: c.name, score: score(c.overall, locale), votes: c.votes })
    : fmt(t.company.metaNoScore, { name: c.name });
  const title = c.overall != null
    ? fmt(t.company.seoTitle, { name: c.name, score: score(c.overall, locale) })
    : fmt(t.company.seoTitleNoScore, { name: c.name });
  return {
    title: { absolute: title },
    description,
    // Se indexan todas las fichas del directorio, también sin votos: son la puerta de entrada desde Google.
    // Solo las fichas provisionales (creadas por enlace o documento) esperan al primer voto.
    robots: c.votes === 0 && c.provisional ? { index: false, follow: true } : undefined,
    alternates: {
      canonical: `/${locale}/empresa/${slug}`,
      languages: { ...Object.fromEntries(LOCALES.map((l) => [l, `/${l}/empresa/${slug}`])), "x-default": `/es/empresa/${slug}` },
    },
    openGraph: { title, description, siteName: t.brand.name, locale, type: "website", images: [{ url: "/og.png?v=2", width: 1200, height: 630, alt: "Quintaval" }] },
    twitter: { card: "summary_large_image", title, description, images: ["/og.png?v=2"] },
  };
}

export default async function CompanyPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  const r = isLocale(locale) ? await getPublicCompany(slug) : null;
  const t = getDictionary(isLocale(locale) ? locale : "es");
  const c = r?.company;

  // Párrafo con cifras, en el HTML del servidor: lo que Google lee de la ficha
  const summary = c && [
    c.overall != null
      ? fmt(t.company.summaryScore, {
          name: c.name, score: score(c.overall, locale),
          votes: c.votes === 1 ? t.company.voteOne : fmt(t.company.votes, { n: c.votes }),
        })
      : fmt(t.company.summaryNoScore, { name: c.name }),
    r.rank ? fmt(t.company.summaryRank, { country: r.rank.country }) : null,
    t.company.summaryProof,
  ].filter(Boolean).join(" ");

  // schema.org: EmployerAggregateRating arriba con itemReviewed, como pide Google
  // (https://developers.google.com/search/docs/appearance/structured-data/employer-rating)
  const jsonLd = c && c.overall != null && c.votes > 0 && {
    "@context": "https://schema.org",
    "@type": "EmployerAggregateRating",
    itemReviewed: { "@type": "Organization", name: c.name },
    ratingValue: c.overall,
    ratingCount: c.votes,
    bestRating: 5,
    worstRating: 1,
  };
  const related = c ? await getRelated(c) : [];
  const locName = (iso2: string) => new Intl.DisplayNames([locale], { type: "region" }).of(iso2) ?? iso2;
  const secName = (code: string) => (t.sectors as Record<string, string>)[code[0]!] ?? code;

  return (
    <Suspense>
      <AppShell>
        <CompanyView slug={slug} initial={r} />
        {c && (
          <Suspense fallback={null}>
            <JobOffers name={c.name} country={c.country} locale={isLocale(locale) ? locale : "es"} />
          </Suspense>
        )}
        {summary && <p className="text-sm text-ink-soft">{summary}</p>}
        {c && related.length > 0 && (
          <nav aria-labelledby="related-title" className="space-y-2">
            <h2 id="related-title" className="font-serif text-xl font-medium text-ink">
              {fmt(t.company.relatedTitle, { sector: secName(c.sector).toLowerCase(), country: locName(c.country) })}
            </h2>
            <ul className="divide-y divide-track border-y border-track">
              {related.map((r) => (
                <li key={r.id}>
                  <Link href={`/${locale}/empresa/${r.slug}`} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:bg-surface">
                    <span className="min-w-0 truncate font-semibold text-ink">{t.company.workingAt} {r.name} <span aria-hidden>{flag(r.country)}</span></span>
                    <span className="font-serif text-lg tabular-nums text-ink">{r.overall == null ? "–" : score(r.overall, locale)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
        {jsonLd && (
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
        )}
      </AppShell>
    </Suspense>
  );
}
