"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BarChart3, FlaskConical, Plus, Swords } from "lucide-react";
import { LOCALES } from "@/lib/i18n";
import { getBackend } from "@/lib/client/backend";
import { useI18n } from "@/components/i18n-provider";
import { Logo } from "@/components/brand";
import { VerifyFlow, PENDING_RATE_KEY, readCodeWait, readLoginWait, storeUpgradeCode, type RateTarget } from "@/components/verify-flow";
import { InstallPrompt } from "@/components/install-prompt";
import { initOrigin, track } from "@/lib/client/funnel";
import { reloadIfStale, reportError } from "@/lib/client/stale-reload";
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
 * Marco común: cabecera (logo e idioma), aviso de demo, pie, flujo de valoración y
 * la barra inferior con el botón rosa «Valorar» en el centro (el disparador).
 * `tone`: "dark" en la portada, que abre a toda pantalla sobre tinta.
 */
export function AppShell({ children, tone = "light" }: { children: React.ReactNode; tone?: "light" | "dark" }) {
  const { t, locale } = useI18n();
  const pathname = usePathname();
  // La URL se lee en el cliente tras montar: useSearchParams haría que Next.js
  // renunciase a pintar la página en el servidor (y Google la vería vacía).
  const [search, setSearch] = useState("");
  useEffect(() => { setSearch(window.location.search); }, [pathname]);
  const params = new URLSearchParams(search);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<RateTarget | null>(null);
  const [pageTarget, setPageTarget] = useState<RateTarget | null>(null);
  const [voted, setVoted] = useState(0);
  const openFlow = useCallback((t?: RateTarget | null) => { setTarget(t ?? null); setOpen(true); }, []);
  const demo = getBackend().mode === "demo";
  const onCompany = pathname.includes("/empresa/");

  // Medición anónima: origen de la visita (?o= del enlace) y una visita por pestaña.
  useEffect(() => { initOrigin(); track("visit"); }, []);

  // Errores técnicos sueltos del navegador: se envían (máx. 3 por página) para poder arreglarlos.
  useEffect(() => {
    let sent = 0;
    const onErr = (e: ErrorEvent | PromiseRejectionEvent) => {
      if (sent >= 3) return;
      const err = "reason" in e ? e.reason : e.error ?? e.message;
      if (!err || reloadIfStale(err)) return;
      sent++; reportError(err);
    };
    window.addEventListener("error", onErr);
    window.addEventListener("unhandledrejection", onErr);
    return () => { window.removeEventListener("error", onErr); window.removeEventListener("unhandledrejection", onErr); };
  }, []);

  // Volver del correo con el código: si el navegador recargó la página, se reabre la valoración en el paso del código.
  useEffect(() => {
    const wait = readCodeWait() ?? readLoginWait();
    if (wait) openFlow(wait.target);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Vuelta del Magic Link a otra página (p. ej. la portada): si hay sesión y una valoración pendiente reciente, se retoma.
  useEffect(() => {
    let raw: string | null = null;
    try { raw = localStorage.getItem(PENDING_RATE_KEY); } catch { return; }
    if (!raw) return;
    let pending: { path?: string; at?: number } = {};
    try { pending = JSON.parse(raw); } catch { /* valor corrupto */ }
    const fresh = typeof pending.at === "number" && Date.now() - pending.at < 60 * 60 * 1000;
    const path = typeof pending.path === "string" && pending.path.startsWith("/") && !pending.path.startsWith("//") ? pending.path : null;
    if (!fresh || !path) { try { localStorage.removeItem(PENDING_RATE_KEY); } catch { /* */ } return; }
    let cancelled = false;
    void getBackend().getSessionEmail().then((email) => {
      if (cancelled || !email) return;
      try { localStorage.removeItem(PENDING_RATE_KEY); } catch { /* */ }
      if (window.location.pathname + window.location.search !== path) router.replace(path, { scroll: false });
      setSearch(new URL(path, window.location.origin).search);
    });
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Enlace del correo de mejora: ?mejora=CODE en una ficha guarda el código y abre la valoración para añadir la prueba.
  useEffect(() => {
    const code = params.get("mejora");
    if (!code || !/^[A-Za-z0-9_-]{32,64}$/.test(code)) return;
    const slug = pathname.match(/\/empresa\/([^/?#]+)/)?.[1];
    if (!slug) return;
    storeUpgradeCode(decodeURIComponent(slug), code);
    router.replace(`${pathname}?rate=1`, { scroll: false });
    setSearch("?rate=1");
  }, [search, pathname, router]); // eslint-disable-line react-hooks/exhaustive-deps

  // Vuelta del Magic Link: ?rate=1 abre el flujo. En una ficha, en cuanto se conoce su empresa.
  useEffect(() => {
    if (params.get("rate") !== "1" || (onCompany && !pageTarget)) return;
    openFlow(onCompany ? pageTarget : null);
    router.replace(pathname, { scroll: false });
    setSearch("");
  }, [search, router, pathname, onCompany, pageTarget, openFlow]); // eslint-disable-line react-hooks/exhaustive-deps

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
      <header className={cn("sticky top-0 z-30", tone === "dark" ? "bg-ink text-background" : "border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/80")}>
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-2 px-4">
          <Link href={`/${locale}`} aria-label={t.brand.name} className={tone === "dark" ? "[&_span]:text-background" : undefined}><Logo name={t.brand.name} /></Link>
          <nav aria-label={t.nav.language} className="flex gap-1 text-xs font-semibold tracking-widest">
            {LOCALES.map((l) => (
              <Link key={l} href={swapLocale(l)} hrefLang={l} aria-current={l === locale ? "true" : undefined}
                className={cn("rounded px-2 py-1.5 uppercase",
                  l === locale ? (tone === "dark" ? "text-background underline decoration-accent decoration-2 underline-offset-4" : "text-ink underline decoration-accent decoration-2 underline-offset-4")
                    : (tone === "dark" ? "text-background/60 hover:text-background" : "text-muted-foreground hover:text-ink"))}>
                {l}
              </Link>
            ))}
          </nav>
        </div>
      </header>

      <main className={cn("mx-auto max-w-3xl space-y-8 px-4 pb-36", tone === "dark" ? "pt-0" : "pt-6")}>
        {children}
        <InstallPrompt />
        <footer className="border-t pt-6 text-center text-xs text-muted-foreground">
          <p>{t.footer.legal}</p>
          <p className="mt-1">© {new Date().getFullYear()} {t.brand.name}</p>
        </footer>
      </main>

      <nav aria-label={t.nav.rate} className="fixed inset-x-3 bottom-4 z-40 mx-auto flex h-[74px] max-w-[420px] items-center justify-between rounded-full bg-ink px-7 text-background shadow-lg">
        <Link href={`/${locale}`} aria-current={!onCompare && !onCompany ? "page" : undefined}
          className={cn("flex min-w-[56px] flex-col items-center gap-0.5 text-[11px] font-semibold", !onCompare && !onCompany ? "text-background" : "text-background/70 hover:text-background")}>
          <BarChart3 className="h-[22px] w-[22px]" aria-hidden />{t.nav.bolsa}
        </Link>
        <button type="button" onClick={() => openFlow(pageTarget)} aria-label={t.nav.rate}
          className="qv-pulse -mt-9 flex h-[86px] w-[86px] flex-col items-center justify-center rounded-full border-[6px] border-background bg-accent text-[11px] font-bold tracking-wide text-ink transition-transform active:scale-95">
          <Plus className="h-7 w-7" strokeWidth={2.6} aria-hidden />{t.nav.rateShort}
        </button>
        <Link href={`/${locale}/comparar`} aria-current={onCompare ? "page" : undefined}
          className={cn("flex min-w-[56px] flex-col items-center gap-0.5 text-[11px] font-semibold", onCompare ? "text-background" : "text-background/70 hover:text-background")}>
          <Swords className="h-[22px] w-[22px]" aria-hidden />{t.nav.duel}
        </Link>
      </nav>

      <VerifyFlow open={open} target={target} onClose={() => setOpen(false)} onVoted={() => setVoted((v) => v + 1)} />
    </RateFlowCtx.Provider>
  );
}
