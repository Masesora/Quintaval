import { ExternalLink } from "lucide-react";
import { fmt, getDictionary, type Locale } from "@/lib/i18n";
import { getJobOffers } from "@/lib/server/jobs";

/**
 * Ofertas de empleo de la empresa, debajo de su nota (servidor; no bloquea la ficha).
 * Rotulado como publicidad: el portal paga por clic. No influye en la nota.
 */
export async function JobOffers({ name, country, locale }: { name: string; country: string; locale: Locale }) {
  const jobs = await getJobOffers(name, country);
  if (jobs.length === 0) return null;
  const t = getDictionary(locale).jobs;
  return (
    <section aria-labelledby="jobs-title" className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="jobs-title" className="font-serif text-xl font-medium text-ink">{fmt(t.title, { name })}</h2>
        <span className="shrink-0 text-[10.5px] font-bold uppercase tracking-[0.14em] text-muted-foreground">{t.ad}</span>
      </div>
      <ul className="divide-y divide-track border-y border-track">
        {jobs.map((j) => (
          <li key={j.link}>
            <a href={j.link} target="_blank" rel="sponsored nofollow noopener noreferrer"
              className="flex items-center justify-between gap-3 py-3 hover:bg-surface">
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-ink">{j.title}</span>
                <span className="block truncate text-xs text-muted-foreground">{[j.location, j.salary].filter(Boolean).join(" · ")}</span>
              </span>
              <ExternalLink className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            </a>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">{t.note}</p>
    </section>
  );
}
