/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#F6F3EC",
        linen: "#EFEAE0",
        parchment: "#FCFBF7",
        ink: "#18181B",
        slateMuted: "#52525B",
        brass: "#9A6B2F",
        sage: "#2E6F5E",
        crimson: "#9F2B2B",
      },
      fontFamily: {
        serif: ["Newsreader", "Georgia", "Times New Roman", "serif"],
        sans: ["Inter", "system-ui", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "Consolas", "monospace"],
      },
      boxShadow: {
        paper: "0 1px 2px rgba(24, 24, 27, 0.04), 0 6px 18px -10px rgba(24, 24, 27, 0.08)",
        brassSoft: "0 0 0 1px rgba(154, 107, 47, 0.35), 0 4px 12px -4px rgba(154, 107, 47, 0.14)",
      },
    },
  },
  plugins: [],
};
