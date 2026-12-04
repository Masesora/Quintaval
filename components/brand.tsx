import { ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";

/** Isotipo Quintaval: anillo esmeralda (la "Q") con cola rosa y cinco marcas (los 5 pilares). */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("h-7 w-7", className)} aria-hidden>
      <rect width="32" height="32" rx="7.5" fill="#3B4D3B" />
      <circle cx="15.5" cy="15" r="7.5" fill="none" stroke="#FFFFFF" strokeWidth="3.3" />
      <path d="M20.8 20.3 25 24.5" stroke="#FF4FA3" strokeWidth="3.6" strokeLinecap="round" />
      {[0, 1, 2, 3, 4].map((i) => {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
        return <circle key={i} cx={15.5 + 2.6 * Math.cos(a)} cy={15 + 2.6 * Math.sin(a)} r="1.15" fill="#FFFFFF" />;
      })}
    </svg>
  );
}

export function Logo({ name }: { name: string }) {
  return (
    <span className="font-brand flex items-center gap-2 text-[19px] font-semibold tracking-tight text-ink">
      <LogoMark />
      {name}
    </span>
  );
}

/** Sello oficial de verificación. Siempre esmeralda; nunca se usa para otra cosa. */
export function VerifiedSeal({
  label, size = "md", className,
}: { label: string; size?: "sm" | "md"; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full bg-brand-50 font-medium text-brand ring-1 ring-inset ring-brand-200",
        size === "sm" ? "px-1.5 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs",
        className,
      )}
    >
      <ShieldCheck className={size === "sm" ? "h-3 w-3" : "h-3.5 w-3.5"} aria-hidden />
      {label}
    </span>
  );
}
