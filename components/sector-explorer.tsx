"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { getBackend } from "@/lib/client/backend";
import { SECTOR_CODES, flag } from "@/lib/data/catalog";
import { useI18n } from "@/components/i18n-provider";
import { fmtScore } from "@/lib/utils";
import type { PublicCompany } from "@/lib/domain";

/** Solo se muestra el número de empresas de un sector cuando es una cifra que suma. */
const MIN_SHOWN_COUNT = 100;
const PAGE = 20;

/**
 * Directorio por sector, al estilo de las categorías de una guía: cada sector abre la
 * lista de sus empresas para buscar la tuya y valorarla. Sin números de votos.
 */
export function SectorExplorer({ country }: { country: string }) {
  const { t, f, n, locale, sectorName } = useI18n();
  const [sectors, setSectors] = useState<{ sector: string; companies: number }[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [items, setItems] = useState<PublicCompany[]>([]);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    setOpen(null);
    void getBackend().sectorOverview(country)
      .then((r) => { if (alive) setSectors(r.filter((s) => (SECTOR_CODES as readonly string[]).includes(s.sector))); })
      .catch(() => { if (alive) setSectors([]); });
    return () => { alive = false; };
  }, [country]);

  const load = async (sector: string, offset: number) => {
    setBusy(true);
    try {
      const page = await getBackend().listDirectory(sector, country, PAGE, offset);
      setItems((prev) => (offset === 0 ? page : [...prev, ...page]));
      setMore(page.length === PAGE);
    } catch { if (offset === 0) setItems([]); setMore(false); } finally { setBusy(false); }
  };

  const pick = (sector: string) => { setOpen(sector); setItems([]); void load(sector, 0); };

  if (!sectors || sectors.length === 0) return null;

  return (
    <section aria-labelledby="sectors-title" className="space-y-4">
      <header>
        <h2 id="sectors-title" className="font-serif text-[2.4rem] font-medium leading-none tracking-[-0.03em] text-ink">{t.ranking.sectorsTitle}</h2>
        <p className="mt-1.5 text-sm text-muted-foreground">{t.ranking.sectorsSubtitle}</p>
      </header>

      {open == null ? (
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {sectors.map((s) => (
            <li key={s.sector}>
              <button type="button" onClick={() => pick(s.sector)}
                className="flex h-full min-h-[72px] w-full flex-col justify-between rounded-2xl border border-ink/15 bg-background px-4 py-3 text-left transition-colors hover:border-ink/50">
                <span className="text-[15px] font-semibold leading-tight text-ink">{sectorName(s.sector)}</span>
                {s.companies >= MIN_SHOWN_COUNT && (
                  <span className="mt-1 text-xs tabular-nums text-muted-foreground">{f(t.ranking.sectorCount, { n: n(s.companies) })}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="space-y-3">
          <button type="button" onClick={() => setOpen(null)} className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink">
            <ArrowLeft className="h-4 w-4" aria-hidden /> {t.ranking.sectorBack}
          </button>
          <h3 className="text-xl font-semibold text-ink">{sectorName(open)}</h3>
          <ul className="divide-y overflow-hidden rounded-xl border bg-background">
            {items.map((c) => (
              <li key={c.id}>
                <Link href={`/${locale}/empresa/${c.slug}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface">
                  <span className="min-w-0 truncate text-[15px] font-medium text-ink">{c.name} <span aria-hidden>{flag(c.country)}</span></span>
                  <span className="flex shrink-0 items-center gap-1 text-sm">
                    {c.overall != null && <b className="font-serif text-xl font-semibold text-ink">{fmtScore(c.overall, locale)}</b>}
                    <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
                  </span>
                </Link>
              </li>
            ))}
            {busy && items.length === 0 && Array.from({ length: 5 }).map((_, i) => (
              <li key={i} className="px-4 py-3.5"><span className="block h-4 w-2/3 animate-pulse rounded bg-track" /></li>
            ))}
          </ul>
          {more && (
            <button type="button" disabled={busy} onClick={() => void load(open, items.length)}
              className="w-full rounded-full border border-ink/25 py-3 text-sm font-semibold text-ink hover:border-ink/60 disabled:opacity-50">
              {t.ranking.sectorMore}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
