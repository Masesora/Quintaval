"use client";

import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISSED = "qv_install_dismissed";

/**
 * Invitación discreta a instalar la web (Android/Chrome). Instalada, Quintaval
 * aparece en el menú Compartir de Maps o LinkedIn. No interrumpe: una línea
 * al final de la página, y si se descarta no vuelve en 30 días.
 */
export function InstallPrompt() {
  const { t } = useI18n();
  const [event, setEvent] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => {});
    try {
      const at = Number(localStorage.getItem(DISMISSED) ?? 0);
      if (Date.now() - at < 30 * 24 * 3600_000) return;
    } catch { /* modo privado */ }
    const onPrompt = (e: Event) => { e.preventDefault(); setEvent(e as BeforeInstallPromptEvent); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (!event) return null;
  const dismiss = () => {
    try { localStorage.setItem(DISMISSED, String(Date.now())); } catch { /* modo privado */ }
    setEvent(null);
  };

  return (
    <aside className="flex items-center gap-3 rounded-xl border bg-surface px-4 py-3 text-sm">
      <p className="flex-1 text-ink-soft">{t.install.text}</p>
      <Button variant="outline" size="sm" onClick={async () => { await event.prompt(); setEvent(null); }}>
        <Download className="h-4 w-4" aria-hidden /> {t.install.button}
      </Button>
      <button type="button" onClick={dismiss} aria-label={t.install.dismiss} className="text-muted-foreground hover:text-ink">
        <X className="h-4 w-4" aria-hidden />
      </button>
    </aside>
  );
}
