import { SUPABASE_PUBLIC_KEY } from "@/lib/supabase-key";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";

export const dynamic = "force-dynamic";

/**
 * Destino del Magic Link (flujo PKCE). Intercambia el código por una sesión en
 * cookies y vuelve a la app con ?rate=1 para abrir el flujo de valoración.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const nextParam = url.searchParams.get("next") ?? "/es?rate=1";
  // Solo rutas internas: evita open redirect
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/es";

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = SUPABASE_PUBLIC_KEY;
  if (!code || !supabaseUrl || !anon) return NextResponse.redirect(new URL(next, url.origin));

  const store = await cookies();
  const supabase = createServerClient(supabaseUrl, anon, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => list.forEach(({ name, value, options }) => store.set(name, value, options)),
    },
  });
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  const dest = new URL(next, url.origin);
  if (error) dest.searchParams.set("auth_error", "1");
  return NextResponse.redirect(dest);
}
