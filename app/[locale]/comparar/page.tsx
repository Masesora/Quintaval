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
  return { title, description: t.versus.subtitle, openGraph: { title, description: t.versus.subtitle, siteName: t.brand.name } };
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
