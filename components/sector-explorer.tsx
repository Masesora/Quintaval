"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { getBackend } from "@/lib/client/backend";
import { SECTOR_CODES, flag } from "@/lib/data/catalog";
import { useI18n } from "@/components/i18n-provider";
import { cn, fmtScore } from "@/lib/utils";
import type { PublicCompany } from "@/lib/domain";

const PAGE = 20;

/**
 * Lista de empresas de todos los sectores, mezcladas: primero las que tienen nota y el resto
 * intercaladas por sector. Los sectores son un filtro (chips), sin números de empresas ni de votos.
 */
export function SectorExplorer({ country, title }: { country: string; title: "champions" | "all" }) {
  const { t, locale, sectorName } = useI18n();
  const [sectors, setSectors] = useState<string[]>([]);
  const [sector, setSector] = useState("");
  const [items, setItems] = useState<PublicCompany[] | null>(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void getBackend().sectorOverview(country)
      .then((r) => { if (alive) setSectors(SECTOR_CODES.filter((c) => r.some((s) => s.sector === c))); })
      .catch(() => { if (alive) setSectors([]); });
    return () => { alive = false; };
  }, [country]);

  const load = async (offset: number) => {
    setBusy(true);
    try {
      const page = await getBackend().listDirectory(sector, country, PAGE, offset);
      setItems((prev) => (offset === 0 || !prev ? page : [...prev, ...page]));
      setMore(page.length === PAGE);
    } catch { if (offset === 0) setItems([]); setMore(false); } finally { setBusy(false); }
  };

  useEffect(() => { setItems(null); void load(0); }, [sector, country]); // eslint-disable-line react-hooks/exhaustive-deps

  if (items && items.length === 0 && !sector) return null;

  return (
    <section aria-labelledby="companies-title" className="space-y-4">
      <h2 id="companies-title" className="font-serif text-[3.1rem] font-medium leading-[0.95] tracking-[-0.04em] text-ink sm:text-[4.4rem]">
        {title === "champions"
          ? <>{t.ranking.championsTitle} <em className="font-normal text-brand">{t.ranking.championsEm}</em></>
          : t.ranking.allCompanies}
      </h2>

      {sectors.length > 1 && (
        <nav aria-label={t.ranking.sector} className="qv-noscroll -mx-4 flex gap-2 overflow-x-auto px-4">
          {["", ...sectors].map((code) => (
            <button key={code || "all"} type="button" onClick={() => setSector(code)} aria-pressed={sector === code}
              className={cn("shrink-0 rounded-full border px-3.5 py-2 text-sm font-semibold transition-colors",
                sector === code ? "border-ink bg-ink text-background" : "border-ink/20 text-ink hover:border-ink/50")}>
              {code ? sectorName(code) : t.ranking.allSectors}
            </button>
          ))}
        </nav>
      )}

      <ul className="divide-y overflow-hidden rounded-xl border bg-background">
        {(items ?? []).map((c) => (
          <li key={c.id}>
            <Link href={`/${locale}/empresa/${c.slug}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface">
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-semibold text-ink">{c.name} <span aria-hidden>{flag(c.country)}</span></span>
                <span className="block truncate text-xs text-muted-foreground">{sectorName(c.sector)}</span>
              </span>
              <span className="flex shrink-0 items-center gap-1">
                {c.overall != null && <b className="font-serif text-2xl font-semibold text-ink">{fmtScore(c.overall, locale)}</b>}
                <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
              </span>
            </Link>
          </li>
        ))}
        {items == null && Array.from({ length: 6 }).map((_, i) => (
          <li key={i} className="px-4 py-4"><span className="block h-4 w-2/3 animate-pulse rounded bg-track" /></li>
        ))}
      </ul>
      {more && (
        <button type="button" disabled={busy} onClick={() => void load(items?.length ?? 0)}
          className="w-full rounded-full border border-ink/25 py-3 text-sm font-semibold text-ink hover:border-ink/60 disabled:opacity-50">
          {t.ranking.sectorMore}
        </button>
      )}
    </section>
  );
}
