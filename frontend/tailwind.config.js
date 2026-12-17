/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#060911",
        sidebar: "#05070E",
        surface: "#0C1220",
        elevated: "#11192C",
        borderSubtle: "rgba(255, 255, 255, 0.08)",
        accentBlue: "#3B82F6",
        accentViolet: "#8B5CF6",
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "Consolas", "monospace"],
      },
      boxShadow: {
        glass: "0 12px 36px -14px rgba(0, 0, 0, 0.72), inset 0 1px 0 0 rgba(255, 255, 255, 0.05)",
        glowBlue: "0 0 24px -6px rgba(59, 130, 246, 0.35)",
        glowViolet: "0 0 24px -6px rgba(139, 92, 246, 0.32)",
      },
    },
  },
  plugins: [],
};
