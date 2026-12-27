import { NextResponse, type NextRequest } from "next/server";
import { isLocale, negotiateLocale } from "@/lib/i18n/config";

/** Redirige "/" y cualquier ruta sin prefijo de idioma a /es o /en (cookie > Accept-Language). */
export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const first = pathname.split("/")[1];
  if (isLocale(first)) {
    const res = NextResponse.next();
    res.cookies.set("qv_locale", first, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
    return res;
  }
  const cookie = req.cookies.get("qv_locale")?.value;
  const locale = isLocale(cookie) ? cookie : negotiateLocale(req.headers.get("accept-language"));
  const url = req.nextUrl.clone();
  // Enlace corto para difundir: /votar abre la valoración directamente («¿En qué empresa has trabajado?»)
  if (pathname === "/votar" || pathname === "/votar/") {
    url.pathname = `/${locale}`;
    const o = req.nextUrl.searchParams.get("o");
    url.search = o ? `?rate=1&o=${encodeURIComponent(o)}` : "?rate=1";
    return NextResponse.redirect(url);
  }
  url.pathname = `/${locale}${pathname === "/" ? "" : pathname}`;
  url.search = search;
  return NextResponse.redirect(url);
}

export const config = {
  // Excluye API, callback de auth, assets e iconos
  matcher: ["/((?!api|auth|_next|icon|favicon|robots|sitemap|.*\\.).*)"],
};
