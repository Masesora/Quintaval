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
      <AppShell>
        <section className="qv-up space-y-5 py-10 text-center">
          <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-ink text-background">
            <SearchX className="h-9 w-9" aria-hidden />
          </span>
          <h1 className="font-serif text-[2.4rem] font-medium leading-tight tracking-[-0.03em] text-ink">{t.sharePage.title}</h1>
          <p className="mx-auto max-w-md text-ink-soft">{r.status === "person" ? t.sharePage.person : t.sharePage.invalid}</p>
          <Link href={`/${locale}`} className="inline-flex h-12 items-center rounded-full bg-ink px-6 text-sm font-semibold text-background hover:bg-ink/90">
            {t.sharePage.search}
          </Link>
        </section>
      </AppShell>
    </Suspense>
  );
}
