import type { Config } from "tailwindcss";

/**
 * Identidad visual Quintaval v3: papel beige, azul marino (del logo), turquesa y rosa chicle.
 *
 * Contraste WCAG AA verificado sobre papel #F2EADB:
 *  - ink #0F172A: 14,9:1.
 *  - brand #0B625D (turquesa profundo, para TEXTO y fondos con texto claro): 6,0:1; blanco encima 6,0:1.
 *  - brand-vivid #1FB2AA (turquesa de superficie): solo con texto ink encima (6,8:1), nunca blanco.
 *  - accent #FF4FA3: NUNCA con texto blanco. Los CTA llevan texto ink (5,9:1).
 *  - accent-ink #B0175F: el rosa para TEXTO (notas bajas), 5,6:1.
 */
export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./hooks/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        background: "#F2EADB", // papel
        surface: "#EBE1CF",
        track: "#E2D6C0",
        border: "#DCCFB6",
        ink: { DEFAULT: "#0F172A", soft: "#334155" },
        muted: { DEFAULT: "#EBE1CF", foreground: "#555963" }, // 5,9:1 sobre papel
        brand: {
          DEFAULT: "#0B625D", // turquesa profundo: texto, verificación, enlaces
          vivid: "#1FB2AA", // turquesa de superficie: fichas, barras
          50: "#E3F1EE",
          100: "#CBE7E2",
          200: "#9FD5CD",
          300: "#6FC2B8",
          400: "#3DB3A8",
          500: "#1FB2AA",
          700: "#0B625D",
          800: "#094F4B",
          900: "#073D3A",
          strong: "#094F4B",
          soft: "#E3F1EE",
        },
        accent: {
          DEFAULT: "#FF4FA3", // rosa chicle: CTA, insignias, notas bajas (rellenos)
          hover: "#FF6BB3",
          soft: "#FFE3EF",
          ink: "#B0175F", // rosa para texto
          strong: "#B0175F",
        },
      },
      borderRadius: { lg: "0.75rem", md: "0.5rem", sm: "0.375rem" },
      fontFamily: {
        sans: ['"Twemoji Country Flags"', '"Inter Variable"', "-apple-system", "BlinkMacSystemFont", '"Segoe UI"', "Roboto", "sans-serif"],
        serif: [
          '"Twemoji Country Flags"',
          '"Newsreader Variable"',
          '"New Century Schoolbook"',
          '"Century Schoolbook"',
          '"TeX Gyre Schola"',
          "Georgia",
          "serif",
        ],
      },
      boxShadow: { card: "0 1px 2px rgba(15,23,42,.05), 0 1px 3px rgba(15,23,42,.07)" },
      keyframes: {
        "fade-up": { from: { opacity: "0", transform: "translateY(6px)" }, to: { opacity: "1", transform: "none" } },
        flash: { "0%": { backgroundColor: "#CBE7E2" }, "100%": { backgroundColor: "transparent" } },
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
