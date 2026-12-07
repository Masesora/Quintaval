"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PublicCompany, RankingOrder } from "@/lib/domain";
import { BackendError, getBackend, type ErrorCode } from "@/lib/client/backend";

export interface RankingFilters { q: string; country: string; sector: string; order: RankingOrder }

interface State {
  items: PublicCompany[];
  candidates: PublicCompany[];
  stats: { companies: number; votes: number } | null;
  loading: boolean;
  error: ErrorCode | null;
  live: boolean;
  flashed: Set<string>;
}

/**
 * Ranking + empresas cerca de entrar en él, en vivo.
 * La nota es pública desde el primer voto: tras un voto se actualiza el
 * contador al momento y se recarga (agrupando ráfagas) para mover la nota y el orden.
 */
export interface RankingInitial {
  items: PublicCompany[];
  candidates: PublicCompany[];
  stats: { companies: number; votes: number } | null;
}

export function useRanking(filters: RankingFilters, limit = 10, initial?: RankingInitial | null) {
  const [state, setState] = useState<State>({
    items: initial?.items ?? [], candidates: initial?.candidates ?? [], stats: initial?.stats ?? null,
    loading: !initial, error: null, live: false, flashed: new Set(),
  });
  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  const abortRef = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const backend = getBackend();
      const [data, candidates] = await Promise.all([
        backend.listCompanies({ ...filtersRef.current, limit }, ac.signal),
        backend.unlockCandidates(filtersRef.current.country, 6),
      ]);
      if (ac.signal.aborted) return;
      setState((s) => ({ ...s, items: data.items, candidates, stats: data.stats, loading: false }));
    } catch (e) {
      if ((e as Error).name === "AbortError" || ac.signal.aborted) return;
      setState((s) => ({ ...s, loading: false, error: e instanceof BackendError ? e.code : "internal" }));
    }
  }, [limit]);

  useEffect(() => { void load(); }, [filters.q, filters.country, filters.sector, filters.order, load]);

  useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>();
    let reload: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = getBackend().subscribe(
      (e) => {
        const patch = (list: PublicCompany[]) =>
          list.map((c) => (c.id === e.id
            ? { ...c, votes: e.votes, unlockRemaining: Math.max(0, c.unlockRemaining - (e.votes - c.votes)) }
            : c));
        clearTimeout(reload);
        reload = setTimeout(() => void load(), 900);
        setState((s) => ({
          ...s,
          items: patch(s.items),
          candidates: patch(s.candidates),
          stats: s.stats ? { ...s.stats, votes: s.stats.votes + 1 } : s.stats,
          flashed: new Set(s.flashed).add(e.id),
        }));
        const t = setTimeout(() => setState((s) => { const f = new Set(s.flashed); f.delete(e.id); return { ...s, flashed: f }; }), 1800);
        timers.add(t);
      },
      (live) => setState((s) => ({ ...s, live })),
    );
    return () => { unsubscribe(); timers.forEach(clearTimeout); clearTimeout(reload); };
  }, [load]);

  return { ...state, reload: load };
}
