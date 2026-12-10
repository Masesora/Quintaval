import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fmt, getDictionary, isLocale } from "@/lib/i18n";
import { getPublicCompany } from "@/lib/server/public-company";
import { AppShell } from "@/components/app-shell";
import { CopyBox } from "@/components/copy-box";

export const dynamic = "force-dynamic";

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const t = getDictionary(locale);
  const r = await getPublicCompany(slug);
  return {
    title: { absolute: `${fmt(t.badge.title, { name: r?.company.name ?? "" })} · ${t.brand.name}` },
    robots: { index: false, follow: true },
  };
}

/**
 * Etiqueta para la web de la empresa: vista previa y el código para pegarlo.
 * La etiqueta es gratuita y solo muestra la nota global y los votos.
 */
export default async function BadgePage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDictionary(locale);
  const r = await getPublicCompany(slug);
  if (!r) notFound();
  const c = r.company;
  const img = `${SITE}/api/etiqueta/${c.slug}${locale === "en" ? "?l=en" : ""}`;
  const href = `${SITE}/${locale}/empresa/${c.slug}?ref=etiqueta`;
  const code = `<a href="${href}" target="_blank" rel="noopener"><img src="${img}" width="360" height="180" alt="${c.name.replace(/"/g, "&quot;")} · Quintaval" loading="lazy"></a>`;

  return (
    <Suspense>
      <AppShell>
        <article className="mx-auto max-w-2xl space-y-6">
          <Link href={`/${locale}/empresa/${c.slug}`} className="text-sm font-semibold underline underline-offset-4">← {c.name}</Link>
          <h1 className="font-serif text-[2.6rem] font-medium leading-none tracking-[-0.03em]">{fmt(t.badge.title, { name: c.name })}</h1>
          <p className="text-sm text-muted-foreground">{t.badge.intro}</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/etiqueta/${c.slug}${locale === "en" ? "?l=en" : ""}`} width={360} height={180} alt={`${c.name} · Quintaval`} className="max-w-full" />
          <CopyBox label={t.badge.codeLabel} value={code} copy={t.badge.copy} copied={t.badge.copied} />
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>{t.badge.where}</li>
            <li>{t.badge.live}</li>
            <li>{t.badge.rule}</li>
          </ul>
        </article>
      </AppShell>
    </Suspense>
  );
}
