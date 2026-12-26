// Ofertas de empleo de una empresa, desde Jooble (programa de webs colaboradoras, pago por clic).
// Paga el portal por cada clic; la empresa valorada no paga nada y su nota no cambia.
// Sin JOOBLE_API_KEY el bloque no aparece. Respuesta cacheada 6 h por empresa.
import "server-only";

export interface JobOffer { title: string; location: string; link: string; updated: string | null; salary: string | null }

const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()
  .replace(/\b(s\.?l\.?u?|s\.?a\.?u?|sociedad|limitada|anonima|grupo|hotel(es)?)\b/g, " ")
  .replace(/[^a-z0-9]+/g, " ").trim();

/** La oferta es de esta empresa si el nombre de la empresa de la oferta contiene el de la ficha (o al revés). */
function sameCompany(a: string, b: string) {
  const x = norm(a), y = norm(b);
  return x.length >= 3 && y.length >= 3 && (x.includes(y) || y.includes(x));
}

export async function getJobOffers(companyName: string, country: string, limit = 5): Promise<JobOffer[]> {
  const key = process.env.JOOBLE_API_KEY;
  if (!key || country !== "ES") return [];
  const host = process.env.JOOBLE_API_HOST || "es.jooble.org";
  try {
    const res = await fetch(`https://${host}/api/${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ keywords: companyName, page: 1 }),
      next: { revalidate: 21600, tags: [`jobs:${norm(companyName)}`] },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { jobs?: Array<Record<string, unknown>> };
    const str = (v: unknown) => (typeof v === "string" ? v.replace(/<[^>]+>/g, "").trim() : "");
    return (data.jobs ?? [])
      .filter((j) => sameCompany(str(j.company), companyName) && /^https:\/\//.test(str(j.link)))
      .slice(0, limit)
      .map((j) => ({
        title: str(j.title).slice(0, 140),
        location: str(j.location).slice(0, 80),
        link: str(j.link),
        updated: str(j.updated) || null,
        salary: str(j.salary) || null,
      }));
  } catch {
    return [];
  }
}
