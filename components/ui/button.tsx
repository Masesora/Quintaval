import { forwardRef } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50 select-none",
  {
    variants: {
      variant: {
        /** CTA principal: rosa chicle con texto ink (5,5:1). Nunca texto blanco sobre rosa. */
        cta: "bg-accent text-ink hover:bg-accent-hover shadow-sm",
        /** Acción secundaria sólida */
        primary: "bg-brand text-white hover:bg-brand-800",
        outline: "border border-brand-200 bg-background text-brand hover:bg-brand-50",
        ghost: "text-ink hover:bg-surface",
      },
      size: { sm: "h-8 px-3", md: "h-10 px-4", lg: "h-12 px-5 text-base", icon: "h-9 w-9" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, ...props }, ref) => (
  <button ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />
));
Button.displayName = "Button";
