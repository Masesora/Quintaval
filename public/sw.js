// Service worker mínimo: hace la web instalable (y visible en el menú Compartir
// de Android). No guarda nada en caché: las notas siempre vienen frescas.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
