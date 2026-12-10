"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/components/i18n-provider";
import { RankingPanel } from "@/components/ranking-panel";
import type { HomeData } from "@/lib/server/public-company";

/** Nombres de ejemplo que el buscador escribe solo mientras nadie teclea. */
const SAMPLES: Record<string, string[]> = {
  es: ["Brisa Software", "Hoteles Faro", "Logística Norte", "Clínica Mar Azul"],
  en: ["Brisa Software", "Hoteles Faro", "Logística Norte", "Clínica Mar Azul"],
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

  return (
    <>
      <section className="mx-[calc(50%-50vw)] flex min-h-[calc(100svh-9rem)] flex-col justify-center bg-ink px-4 pb-10 pt-8 text-background">
        <div className="mx-auto w-full max-w-3xl">
          <p className="qv-up text-xs font-semibold tracking-[0.18em] text-background/65">{t.hero.eyebrow}</p>
          <h1 className="qv-up mt-3 font-serif text-[4.2rem] font-normal leading-[0.9] tracking-[-0.04em] [animation-delay:.12s] sm:text-[6rem]">
            {t.hero.question} <em className="font-medium text-accent">{t.hero.questionEm}</em>
          </h1>
          <label className="qv-up mt-9 block [animation-delay:.25s]">
            <span className="mb-1.5 flex items-center gap-2 text-xs font-semibold tracking-[0.14em] text-background/65">
              {t.hero.searchLabel} <span className="qv-caret inline-block h-3 w-2 bg-accent" aria-hidden />
            </span>
            <input type="search" inputMode="search" autoComplete="off" maxLength={80} value={q}
              onChange={(e) => setQ(e.target.value)} placeholder={typed ? `${typed}…` : ""} aria-label={t.ranking.search}
              className="w-full border-0 border-b-2 border-background bg-transparent pb-2.5 pt-1.5 font-serif text-[1.9rem] text-background outline-none placeholder:text-background/40 focus:border-accent focus-visible:ring-0" />
          </label>
          <p className="qv-up mt-3 max-w-md text-sm text-background/70 [animation-delay:.35s]">{t.hero.explain}</p>
        </div>
      </section>
      <RankingPanel q={q} initial={initial} />
    </>
  );
}
