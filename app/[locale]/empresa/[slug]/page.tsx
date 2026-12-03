import { Suspense } from "react";
import type { Metadata } from "next";
import { fmt, getDictionary, isLocale, LOCALES } from "@/lib/i18n";
import { getPublicCompany } from "@/lib/server/public-company";
import { AppShell } from "@/components/app-shell";
import { CompanyView } from "@/components/company-view";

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
  const title = `${c.name} · ${t.brand.name}`;
  return {
    title,
    description,
    // Las fichas provisionales (creadas desde un enlace) no se indexan hasta revisarlas
    robots: c.provisional && c.votes === 0 ? { index: false } : undefined,
    alternates: { canonical: `/${locale}/empresa/${slug}`, languages: Object.fromEntries(LOCALES.map((l) => [l, `/${l}/empresa/${slug}`])) },
    openGraph: { title, description, siteName: t.brand.name, locale, type: "website" },
    twitter: { card: "summary", title, description },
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

  // schema.org: EmployerAggregateRating (valoración de empresa como empleadora)
  const jsonLd = c && {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: c.name,
    url: `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/${locale}/empresa/${c.slug}`,
    ...(c.overall != null && c.votes > 0
      ? {
          aggregateRating: {
            "@type": "EmployerAggregateRating",
            ratingValue: c.overall,
            ratingCount: c.votes,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
  };

  return (
    <Suspense>
      <AppShell headerCta="outline">
        {jsonLd && (
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
        )}
        <CompanyView slug={slug} initial={r} />
        {summary && <p className="text-sm text-ink-soft">{summary}</p>}
      </AppShell>
    </Suspense>
  );
}
