import type { MetadataRoute } from "next";

/**
 * Web instalable. `share_target` hace que, instalada en Android, Quintaval
 * aparezca en el menú Compartir: desde Google Maps, LinkedIn, una oferta o
 * cualquier web se abre la ficha de esa empresa con el botón «Valorar».
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Quintaval",
    short_name: "Quintaval",
    description: "La nota de quienes trabajaron allí. Comprobado.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#F2EADB",
    theme_color: "#0F172A",
    lang: "es",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    share_target: {
      action: "/compartir",
      method: "GET",
      params: { title: "title", text: "text", url: "url" },
    },
  } as MetadataRoute.Manifest;
}
