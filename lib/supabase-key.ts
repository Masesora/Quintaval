/**
 * Clave pública de Supabase. Admite la clave nueva (sb_publishable_…) y, mientras exista, la antigua (anon, JWT).
 * Supabase retira las claves antiguas en 2027: basta con añadir NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY en Vercel.
 * Las variables NEXT_PUBLIC_ se escriben literalmente para que Next.js las incluya también en el navegador.
 */
export const SUPABASE_PUBLIC_KEY: string | undefined =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || undefined;

/** Cabeceras para llamar a la API REST: la clave nueva va solo en apikey; la antigua (JWT) también como Bearer. */
export function supabaseHeaders(key: string): Record<string, string> {
  return key.startsWith("eyJ") ? { apikey: key, Authorization: `Bearer ${key}` } : { apikey: key };
}
