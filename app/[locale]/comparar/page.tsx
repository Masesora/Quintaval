import { Suspense } from "react";
import type { Metadata } from "next";
import { getDictionary, isLocale } from "@/lib/i18n";
import { AppShell } from "@/components/app-shell";
import { VersusView } from "@/components/versus-view";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getDictionary(locale);
  const title = `${t.versus.title} ${t.versus.titleEm} · ${t.brand.name}`;
  return {
    title, description: t.versus.subtitle,
    // Mientras el duelo dependa de ?a=&b= no se indexa (evita miles de duplicados)
    robots: { index: false, follow: true },
    alternates: { canonical: `/${locale}/comparar` },
    openGraph: { title, description: t.versus.subtitle, siteName: t.brand.name, images: [{ url: "/og.png?v=2", width: 1200, height: 630, alt: "Quintaval" }] },
    twitter: { card: "summary_large_image", images: ["/og.png?v=2"] },
  };
}

export default function ComparePage() {
  return (
    <Suspense>
      <AppShell>
        <VersusView />
      </AppShell>
    </Suspense>
  );
}
