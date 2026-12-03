import type { Config } from "tailwindcss";

/**
 * Identidad visual Quintaval v2 — blanco, verde militar y rosa chicle.
 *
 * Contraste WCAG AA verificado:
 *  - brand #3B4D3B sobre blanco: 9,1:1 → válido para texto y para fondo con texto blanco.
 *  - accent #FF4FA3: NUNCA con texto blanco (3,0:1). Los CTA llevan texto ink (5,5:1).
 *  - accent-ink #B0175F: el rosa para TEXTO (alertas de nota baja), 6,7:1.
 */
export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./hooks/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        background: "#FFFFFF",
        surface: "#F7F7F4",
        track: "#EDEDE7",
        border: "#E4E4DC",
        ink: { DEFAULT: "#182018", soft: "#3A433A" },
        muted: { DEFAULT: "#F7F7F4", foreground: "#5F665C" }, // 5,9:1 sobre blanco
        brand: {
          DEFAULT: "#3B4D3B", // verde militar: estructura, verificación, notas altas
          50: "#F0F3EE",
          100: "#E1E7DD",
          200: "#C4CFBF",
          300: "#9FAE99",
          400: "#7A8C74",
          500: "#5A6E57",
          700: "#3B4D3B",
          800: "#2E3D2E",
          900: "#222D22",
          strong: "#2E3D2E",
          soft: "#F0F3EE",
        },
        accent: {
          DEFAULT: "#FF4FA3", // rosa chicle: CTA, insignias, puntos de atención (rellenos)
          hover: "#FF6BB3",
          soft: "#FFE8F3",
          ink: "#B0175F", // rosa para texto
          strong: "#B0175F", // alias de compatibilidad (texto)
        },
      },
      borderRadius: { lg: "0.75rem", md: "0.5rem", sm: "0.375rem" },
      fontFamily: {
        sans: ['"Inter Variable"', "-apple-system", "BlinkMacSystemFont", '"Segoe UI"', "Roboto", "sans-serif"],
        serif: [
          '"Newsreader Variable"',
          '"New Century Schoolbook"',
          '"Century Schoolbook"',
          '"TeX Gyre Schola"',
          "Georgia",
          "serif",
        ],
      },
      boxShadow: { card: "0 1px 2px rgba(24,32,24,.04), 0 1px 3px rgba(24,32,24,.06)" },
      keyframes: {
        "fade-up": { from: { opacity: "0", transform: "translateY(6px)" }, to: { opacity: "1", transform: "none" } },
        flash: { "0%": { backgroundColor: "#F0F3EE" }, "100%": { backgroundColor: "transparent" } },
        scan: { "0%": { transform: "translateY(-100%)" }, "100%": { transform: "translateY(100%)" } },
      },
      animation: {
        "fade-up": "fade-up .35s ease-out both",
        flash: "flash 1.6s ease-out",
        scan: "scan 1.4s ease-in-out infinite",
      },
    },
  },
  plugins: [],
} satisfies Config;
