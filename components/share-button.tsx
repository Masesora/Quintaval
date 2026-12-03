"use client";

import { useState } from "react";
import { Check, Share2 } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";

/** Web Share API en móvil; copiar enlace en escritorio. */
export function ShareButton({ name, path }: { name: string; path: string }) {
  const { t, f } = useI18n();
  const [copied, setCopied] = useState(false);

  const share = async () => {
    const url = new URL(path, window.location.origin).toString();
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

  return (
    <Button variant="outline" size="sm" onClick={share} aria-live="polite">
      {copied ? <Check className="h-4 w-4" aria-hidden /> : <Share2 className="h-4 w-4" aria-hidden />}
      {copied ? t.share.copied : t.share.button}
    </Button>
  );
}
