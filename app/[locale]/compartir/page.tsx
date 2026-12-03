import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { SearchX } from "lucide-react";
import { getDictionary, isLocale } from "@/lib/i18n";
import { resolveShared } from "@/lib/server/public-company";
import { AppShell } from "@/components/app-shell";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: getDictionary(locale).sharePage.title, robots: { index: false } };
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

/**
 * Destino del menú Compartir (share_target del manifiesto). Lo compartido
 * (Maps, LinkedIn, una oferta, una web) se resuelve en el servidor y se abre
 * la ficha de la empresa. Si no hay empresa, o es una persona, se explica.
 */
export default async function SharePage({
  params, searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) redirect("/");
  const sp = await searchParams;
  const t = getDictionary(locale);
  const r = await resolveShared({ url: first(sp.url), text: first(sp.text), title: first(sp.title) });
  if (r.company) redirect(`/${locale}/empresa/${r.company.slug}`);

  return (
    <Suspense>
      <AppShell headerCta="outline">
        <section className="space-y-4 py-10 text-center">
          <SearchX className="mx-auto h-10 w-10 text-muted-foreground" aria-hidden />
          <h1 className="text-2xl font-medium text-ink">{t.sharePage.title}</h1>
          <p className="mx-auto max-w-md text-ink-soft">{r.status === "person" ? t.sharePage.person : t.sharePage.invalid}</p>
          <Link href={`/${locale}`} className="inline-flex h-10 items-center rounded-md border border-brand-200 px-4 text-sm font-semibold text-brand hover:bg-brand-50">
            {t.sharePage.search}
          </Link>
        </section>
      </AppShell>
    </Suspense>
  );
}
