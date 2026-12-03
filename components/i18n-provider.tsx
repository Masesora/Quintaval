"use client";

import { createContext, useContext, useMemo } from "react";
import { fmt, getDictionary, type Dictionary, type Locale } from "@/lib/i18n";

interface I18nValue {
  locale: Locale;
  t: Dictionary;
  f: typeof fmt;
  /** Formato numérico localizado */
  n: (v: number, digits?: number) => string;
  countryName: (iso2: string) => string;
  sectorName: (code: string) => string;
}

const Ctx = createContext<I18nValue | null>(null);

export function I18nProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  const value = useMemo<I18nValue>(() => {
    const t = getDictionary(locale);
    const regions = new Intl.DisplayNames([locale], { type: "region" });
    return {
      locale,
      t,
      f: fmt,
      n: (v, digits) =>
        v.toLocaleString(locale, digits == null ? undefined : { minimumFractionDigits: digits, maximumFractionDigits: digits }),
      countryName: (iso2) => regions.of(iso2) ?? iso2,
      sectorName: (code) => t.sectors[code[0] as keyof Dictionary["sectors"]] ?? code,
    };
  }, [locale]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18nValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useI18n fuera de I18nProvider");
  return v;
}
