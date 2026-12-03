import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

export const fmtScore = (n: number | null | undefined, locale = "es") =>
  n == null ? "—" : n.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function fmtPeriod(
  start: string,
  end: string | null,
  locale: string,
  words: { range: string; since: string },
): string {
  const f = (ym: string) => {
    const [y, m] = ym.split("-");
    return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString(locale, { month: "short", year: "numeric" });
  };
  return end
    ? words.range.replace("{start}", f(start)).replace("{end}", f(end))
    : words.since.replace("{start}", f(start));
}

/** Umbrales de color de puntuación (1–5). */
export const HIGH_SCORE = 3.8;
export const LOW_SCORE = 2.8;

/** Color de texto por puntuación, con contraste AA. */
export function scoreText(n: number | null): string {
  if (n == null) return "text-muted-foreground";
  if (n >= HIGH_SCORE) return "text-brand";
  if (n < LOW_SCORE) return "text-accent-ink";
  return "text-ink";
}

/** Color de relleno (barras, puntos) por puntuación. */
export function scoreFill(n: number): string {
  if (n >= HIGH_SCORE) return "bg-brand";
  if (n < LOW_SCORE) return "bg-accent";
  return "bg-brand-300";
}
