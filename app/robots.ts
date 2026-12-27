import type { MetadataRoute } from "next";

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/auth/", "/es/compartir", "/en/compartir", "/es/panel", "/en/panel"] }],
    sitemap: `${SITE}/sitemap.xml`,
    host: SITE,
  };
}
