import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

interface Option { value: string; label: string }

/** Select nativo: mejor UX en móvil (picker del sistema) y accesible por defecto. */
export function Select({
  label, value, onChange, options, placeholder, className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: Option[];
  placeholder?: string;
  className?: string;
}) {
  return (
    <label className={cn("relative block", className)}>
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 w-full appearance-none rounded-md border bg-background text-ink pl-3 pr-8 text-sm"
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-2.5 top-3 h-4 w-4 text-muted-foreground" />
    </label>
  );
}
