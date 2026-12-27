"use client";

import { useState } from "react";
import { Check, Share2 } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { track } from "@/lib/client/funnel";

/** Web Share API en móvil; copiar enlace en escritorio. */
export function ShareButton({ name, path, round, className }: { name: string; path: string; round?: boolean; className?: string }) {
  const { t, f } = useI18n();
  const [copied, setCopied] = useState(false);

  const share = async () => {
    track("share");
    const u = new URL(path, window.location.origin);
    u.searchParams.set("o", "compartido");
    const url = u.toString();
    const text = f(t.share.text, { name });
    if (typeof navigator.share === "function") {
      try { await navigator.share({ title: name, text, url }); return; } catch { /* cancelado: no hacer nada */ return; }
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* sin permiso de portapapeles */ }
  };

  if (round) {
    return (
      <button type="button" onClick={share} aria-label={copied ? t.share.copied : t.share.button} aria-live="polite"
        className={`flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] ${className ?? ""}`}>
        {copied ? <Check className="h-5 w-5" aria-hidden /> : <Share2 className="h-5 w-5" aria-hidden />}
      </button>
    );
  }
  return (
    <Button variant="outline" size="sm" onClick={share} aria-live="polite">
      {copied ? <Check className="h-4 w-4" aria-hidden /> : <Share2 className="h-4 w-4" aria-hidden />}
      {copied ? t.share.copied : t.share.button}
    </Button>
  );
}
