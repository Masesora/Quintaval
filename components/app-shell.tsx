"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FlaskConical } from "lucide-react";
import { LOCALES } from "@/lib/i18n";
import { getBackend } from "@/lib/client/backend";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/brand";
import { VerifyFlow, type RateTarget } from "@/components/verify-flow";
import { InstallPrompt } from "@/components/install-prompt";
import { cn } from "@/lib/utils";

interface RateFlow {
  /** Abre el flujo. Con `target`, empieza en la prueba de esa empresa. */
  open: (target?: RateTarget | null) => void;
  /** La ficha registra su empresa: el botón de la cabecera la valora directamente. */
  setPageTarget: (target: RateTarget | null) => void;
  voted: number;
}
const RateFlowCtx = createContext<RateFlow>({ open: () => {}, setPageTarget: () => {}, voted: 0 });
/** Abre el flujo de valoración desde cualquier pantalla; `voted` cambia tras cada voto. */
export const useRateFlow = () => useContext(RateFlowCtx);

/**
 * Marco común: cabecera (logo, Comparar, idioma, CTA), aviso de demo, pie y flujo de valoración.
 * `headerCta`: "cta" (rosa) solo cuando la pantalla no tiene otro CTA rosa propio.
 */
export function AppShell({ children, headerCta = "cta" }: { children: React.ReactNode; headerCta?: "cta" | "outline" }) {
  const { t, locale } = useI18n();
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<RateTarget | null>(null);
  const [pageTarget, setPageTarget] = useState<RateTarget | null>(null);
  const [voted, setVoted] = useState(0);
  const openFlow = useCallback((t?: RateTarget | null) => { setTarget(t ?? null); setOpen(true); }, []);
  const demo = getBackend().mode === "demo";
  const onCompany = pathname.includes("/empresa/");

  // Vuelta del Magic Link: ?rate=1 abre el flujo. En una ficha, en cuanto se conoce su empresa.
  useEffect(() => {
    if (params.get("rate") !== "1" || (onCompany && !pageTarget)) return;
    openFlow(onCompany ? pageTarget : null);
    router.replace(pathname, { scroll: false });
  }, [params, router, pathname, onCompany, pageTarget, openFlow]);

  const swapLocale = (l: string) => pathname.replace(/^\/(es|en)(?=\/|$)/, `/${l}`) + (params.size ? `?${params}` : "");
  const onCompare = pathname.includes("/comparar");

  return (
    <RateFlowCtx.Provider value={{ open: openFlow, setPageTarget, voted }}>
      {demo && (
        <div className="bg-brand text-white">
          <p className="mx-auto flex max-w-3xl items-center justify-center gap-1.5 px-4 py-1.5 text-center text-xs">
            <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden /> {t.demo.banner}
          </p>
        </div>
      )}
      <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-2 px-4">
          <Link href={`/${locale}`} aria-label={t.brand.name}><Logo name={t.brand.name} /></Link>
          <div className="flex items-center gap-1.5">
            <Link href={`/${locale}/comparar`} aria-current={onCompare ? "page" : undefined}
              className={cn("hidden rounded-md px-2 py-1.5 text-sm font-medium sm:block",
                onCompare ? "text-brand underline decoration-accent decoration-2 underline-offset-[6px]" : "text-ink-soft hover:text-brand")}>
              {t.nav.compare}
            </Link>
            <nav aria-label={t.nav.language} className="flex rounded-md border bg-surface p-0.5 text-xs font-semibold">
              {LOCALES.map((l) => (
                <Link key={l} href={swapLocale(l)} hrefLang={l} aria-current={l === locale ? "true" : undefined}
                  className={cn("rounded px-2 py-1 uppercase", l === locale ? "bg-background text-ink shadow-card" : "text-muted-foreground hover:text-ink")}>
                  {l}
                </Link>
              ))}
            </nav>
            <Button variant={headerCta === "cta" ? "cta" : "outline"} size="sm" onClick={() => openFlow(pageTarget)}>{t.nav.rate}</Button>
          </div>
        </div>
        <div className="border-t sm:hidden">
          <Link href={`/${locale}/comparar`} className={cn("mx-auto block max-w-3xl px-4 py-2 text-sm font-medium",
            onCompare ? "text-brand underline decoration-accent decoration-2 underline-offset-4" : "text-ink-soft")}>
            {t.nav.compare}
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-8 px-4 pb-16 pt-8">
        {children}
        <InstallPrompt />
        <footer className="border-t pt-6 text-center text-xs text-muted-foreground">
          <p>{t.footer.legal}</p>
          <p className="mt-1">© {new Date().getFullYear()} {t.brand.name}</p>
        </footer>
      </main>

      <VerifyFlow open={open} target={target} onClose={() => setOpen(false)} onVoted={() => setVoted((v) => v + 1)} />
    </RateFlowCtx.Provider>
  );
}
