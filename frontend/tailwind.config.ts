import type { Config } from "tailwindcss";

const config: Config = {
  future: { hoverOnlyWhenSupported: true },
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        editor: {
          bg:     "#141414",
          panel:  "#1b1b1b",
          surface:"#242424",
          raised: "#2c2c2c",
          border: "#2f2f2f",
          "border-strong": "#3d3d3d",
          text:   "#ececec",
          muted:  "#8c8c8c",
          faint:  "#5c5c5c",
          accent: "#f5f5f5",
          "accent-dim": "rgba(255,255,255,0.08)",
          yellow: "#d4b45c",
          red:    "#e5625e",
          green:  "#5fbf8f",
          orange: "#c9894a",
          cyan:   "#b0b0b0",
          purple: "#aaaaaa",
        },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "Menlo", "monospace"],
      },
      boxShadow: {
        card: "0 1px 0 rgba(255,255,255,0.04) inset, 0 12px 32px -12px rgba(0,0,0,0.6)",
        pop:  "0 0 0 1px rgba(255,255,255,0.06), 0 24px 64px -16px rgba(0,0,0,0.8)",
      },
      animation: {
        "fade-in":   "fadeIn 0.15s ease-out",
        "slide-up":  "slideUp 0.2s cubic-bezier(0.23,1,0.32,1)",
        "pulse-dot": "pulseDot 2s ease-in-out infinite",
      },
      keyframes: {
        fadeIn:   { from: { opacity: "0" },                              to: { opacity: "1" } },
        slideUp:  { from: { opacity: "0", transform: "translateY(6px)" }, to: { opacity: "1", transform: "translateY(0)" } },
        pulseDot: { "0%,100%": { opacity: "1" },                         "50%": { opacity: "0.35" } },
      },
    },
  },
  plugins: [],
};

export default config;
