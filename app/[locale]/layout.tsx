import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import Script from "next/script";
import { getDictionary, isLocale, LOCALES } from "@/lib/i18n";
import { I18nProvider } from "@/components/i18n-provider";
import "@fontsource-variable/inter";
import "@fontsource-variable/newsreader";
import "../globals.css";

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getDictionary(locale);
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  return {
    metadataBase: new URL(base),
    title: { absolute: t.meta.title },
    description: t.meta.description,
    applicationName: t.brand.name,
    alternates: { canonical: `/${locale}`, languages: { ...Object.fromEntries(LOCALES.map((l) => [l, `/${l}`])), "x-default": "/es" } },
    openGraph: { title: t.meta.title, description: t.meta.description, siteName: t.brand.name, locale, type: "website", images: [{ url: "/og.png?v=2", width: 1200, height: 630, alt: "Quintaval" }] },
    twitter: { card: "summary_large_image", images: ["/og.png?v=2"] },
    robots: { index: true, follow: true },
  };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#F2EADB" };

export default async function LocaleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return (
    <html lang={locale}>
      <body>
        <I18nProvider locale={locale}>{children}</I18nProvider>
        {/* Medición de visitas de Vercel (Web Analytics): sin cookies ni datos personales. Solo en despliegues de Vercel. */}
        {process.env.VERCEL === "1" && <Script src="/_vercel/insights/script.js" strategy="afterInteractive" />}
      </body>
    </html>
  );
}
