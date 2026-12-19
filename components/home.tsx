"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/components/i18n-provider";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { RankingPanel } from "@/components/ranking-panel";
import { useRateFlow } from "@/components/app-shell";
import { getBackend } from "@/lib/client/backend";
import { flag } from "@/lib/data/catalog";
import { fmtScore } from "@/lib/utils";
import { useDebounced } from "@/hooks/use-debounced";
import type { PublicCompany } from "@/lib/domain";
import type { HomeData } from "@/lib/server/public-company";

/** Empresas reales del directorio que el buscador escribe solo mientras nadie teclea. */
const SAMPLES: Record<string, string[]> = {
  es: ["Zara", "Telefónica", "Iberia", "Banco Santander", "Mapfre"],
  en: ["Zara", "Telefónica", "Iberia", "Banco Santander", "Mapfre"],
};

function useTypewriter(words: string[], enabled: boolean) {
  const [text, setText] = useState("");
  useEffect(() => {
    if (!enabled) return;
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setText(words[0] ?? "");
      return;
    }
    let n = 0, i = 0, dir = 1, wait = 0;
    const id = setInterval(() => {
      const w = words[n] ?? "";
      if (wait > 0) { wait--; return; }
      i += dir;
      if (i >= w.length) { dir = -1; wait = 18; }
      if (i <= 0) { dir = 1; n = (n + 1) % words.length; wait = 4; }
      setText(w.slice(0, Math.max(0, i)));
    }, 75);
    return () => clearInterval(id);
  }, [words, enabled]);
  return text;
}

/**
 * Portada: la primera pantalla solo tiene la pregunta, el buscador y una línea que
 * explica el producto. La cinta en vivo y la Bolsa empiezan al desplazarse.
 */
export function Home({ initial }: { initial?: HomeData | null }) {
  const { t, locale } = useI18n();
  const [q, setQ] = useState("");
  const typed = useTypewriter(SAMPLES[locale] ?? SAMPLES.es!, q === "");
  const router = useRouter();
  const rate = useRateFlow();
  const [first, setFirst] = useState<PublicCompany | null>(null);
  // Intro: abre la primera empresa encontrada; si no hay ninguna, el flujo para añadirla.
  const onEnter = () => {
    if (!q.trim()) return;
    if (first) router.push(`/${locale}/empresa/${first.slug}`);
    else rate.open(null);
  };

  return (
    <>
      <section className={`mx-[calc(50%-50vw)] flex flex-col bg-ink px-4 text-background transition-[min-height] duration-300 ${q ? "min-h-0 pb-8 pt-8" : "min-h-[calc(100svh-3.5rem)] pb-32 pt-[12svh]"}`}>
        <div className="mx-auto w-full max-w-3xl">
          <p className="qv-up text-xs font-semibold tracking-[0.18em] text-background/65">{t.hero.eyebrow}</p>
          <h1 className="qv-up mt-3 font-serif text-[4.2rem] font-normal leading-[0.9] tracking-[-0.04em] [animation-delay:.12s] sm:text-[6rem]">
            {t.hero.question}{" "}
            <em className="block font-medium text-accent">{t.hero.questionEm}</em>
          </h1>
          <label className="qv-up mt-9 block [animation-delay:.25s]">
            <span className="mb-1.5 flex items-center gap-2 text-xs font-semibold tracking-[0.14em] text-background/65">
              {t.hero.searchLabel} <span className="qv-caret inline-block h-3 w-2 bg-accent" aria-hidden />
            </span>
            <input type="search" inputMode="search" autoComplete="off" maxLength={80} value={q}
              onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onEnter(); } }} enterKeyHint="search" placeholder={typed ? `${typed}…` : ""} aria-label={t.ranking.search}
              className="w-full appearance-none rounded-none border-0 border-b-2 border-background bg-transparent pb-2.5 pt-1.5 font-serif text-[1.9rem] text-background shadow-none outline-none placeholder:text-background/40 focus:border-accent focus:outline-none focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:shadow-none [&::-webkit-search-cancel-button]:hidden" />
          </label>
          {q.trim() ? <HeroResults q={q} onFirst={setFirst} /> : (
            <p className="qv-up mt-3 max-w-md text-sm text-background/70 [animation-delay:.35s]">{t.hero.explain}</p>
          )}
        </div>
      </section>
      <RankingPanel q={q} initial={initial} />
    </>
  );
}

/**
 * Resultados del buscador de portada, justo debajo del campo: así quien busca ve
 * enseguida su empresa (o cómo añadirla) sin tener que bajar hasta la Bolsa.
 */
function HeroResults({ q, onFirst }: { q: string; onFirst: (c: PublicCompany | null) => void }) {
  const { t, f, locale } = useI18n();
  const rate = useRateFlow();
  const dq = useDebounced(q.trim(), 180);
  const [items, setItems] = useState<PublicCompany[] | null>(null);

  useEffect(() => {
    if (!dq) { setItems(null); return; }
    const ac = new AbortController();
    getBackend().listCompanies({ q: dq, country: "", sector: "", order: "best", limit: 6 }, ac.signal)
      .then((r) => { setItems(r.items); onFirst(r.items[0] ?? null); }).catch(() => { if (!ac.signal.aborted) { setItems([]); onFirst(null); } });
    return () => ac.abort();
  }, [dq]);

  if (items == null) return <p className="mt-4 text-sm text-background/60">…</p>;

  return (
    <div className="mt-4">
      {items.length > 0 && (
        <ul className="divide-y divide-background/15 overflow-hidden rounded-xl border border-background/20">
          {items.map((c) => (
            <li key={c.id}>
              <Link href={`/${locale}/empresa/${c.slug}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-background/10">
                <span className="min-w-0 truncate font-semibold">{c.name} <span aria-hidden>{flag(c.country)}</span></span>
                <span className="shrink-0 text-sm text-background/70">
                  {c.overall != null ? <b className="font-serif text-xl font-normal text-background">{fmtScore(c.overall, locale)}</b> : t.hero.noVotesYet}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <button type="button" onClick={() => rate.open(null)}
        className="mt-3 inline-flex items-center gap-2 rounded-full bg-accent px-4 py-2.5 text-sm font-bold text-ink">
        <Plus className="h-4 w-4" aria-hidden />
        {items.length > 0 ? t.hero.notListed : f(t.hero.addMissing, { name: q.trim() })}
      </button>
    </div>
  );
}
