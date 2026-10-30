import type { Config } from "tailwindcss";

// 所有颜色、字号、圆角、时长都引用 styles/tokens.css 里的变量（界面设计第 4 节、AC-M12-01）
const v = (name: string) => `var(--${name})`;

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    colors: {
      transparent: "transparent",
      current: "currentColor",
      bg0: v("bg-0"),
      bg1: v("bg-1"),
      bg2: v("bg-2"),
      line: v("line"),
      t1: v("text-1"),
      t2: v("text-2"),
      t3: v("text-3"),
      gold: v("gold"),
      goldhi: v("gold-hi"),
      teal: v("teal"),
      ember: v("ember"),
      moss: v("moss"),
      black: v("black"),
      scrim: v("scrim"),
    },
    fontFamily: {
      serif: ["'Noto Serif SC'", "'Cormorant Garamond'", "serif"],
      sans: ["Inter", "'Noto Sans SC'", "system-ui", "sans-serif"],
      num: ["Inter", "'Noto Sans SC'", "sans-serif"],
    },
    fontSize: {
      xs: ["12px", { lineHeight: "1.5" }],
      sm: ["14px", { lineHeight: "1.6" }],
      base: ["16px", { lineHeight: "1.7" }],
      lg: ["20px", { lineHeight: "1.6" }],
      xl: ["28px", { lineHeight: "1.35" }],
      "2xl": ["40px", { lineHeight: "1.2" }],
      "3xl": ["64px", { lineHeight: "1.1" }],
    },
    borderRadius: { none: "0", DEFAULT: "2px", sm: "2px", full: "9999px" },
    extend: {
      transitionTimingFunction: { cine: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
      transitionDuration: { fast: "120ms", mid: "240ms", slow: "480ms" },
      letterSpacing: { label: "0.12em" },
      spacing: { 18: "72px" },
    },
  },
  plugins: [],
} satisfies Config;
