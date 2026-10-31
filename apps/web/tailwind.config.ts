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
      line2: v("line-2"),
      t1: v("text-1"),
      t2: v("text-2"),
      t3: v("text-3"),
      t4: v("text-4"),
      gold: v("gold"),
      goldhi: v("gold-hi"),
      goldtext: v("gold-text"),
      teal: v("teal"),
      ember: v("ember"),
      moss: v("moss"),
      good: v("good"),
      bad: v("bad"),
      black: v("black"),
      white: v("white"),
      scrim: v("scrim"),
    },
    fontFamily: {
      // 中文片名 / 标题：思源宋体；正文：思源黑体（细体）
      serif: ["'Noto Serif SC'", "serif"],
      sans: ["'Noto Sans SC'", "system-ui", "sans-serif"],
      // 英文小标题、大数字、罗马数字：Cinzel；字标：Cinzel Decorative；场记信息和小数字：IBM Plex Mono
      display: ["Cinzel", "'Noto Serif SC'", "serif"],
      logo: ["'Cinzel Decorative'", "Cinzel", "serif"],
      mono: ["'IBM Plex Mono'", "'Noto Sans SC'", "monospace"],
      num: ["'IBM Plex Mono'", "'Noto Sans SC'", "monospace"],
    },
    fontSize: {
      "2xs": ["10px", { lineHeight: "1.5" }],
      xs: ["12px", { lineHeight: "1.5" }],
      sm: ["14px", { lineHeight: "1.6" }],
      base: ["16px", { lineHeight: "1.8" }],
      md: ["17px", { lineHeight: "1.9" }],
      lg: ["20px", { lineHeight: "1.6" }],
      xl: ["28px", { lineHeight: "1.35" }],
      "2xl": ["44px", { lineHeight: "1.2" }],
      "3xl": ["64px", { lineHeight: "1.1" }],
    },
    borderRadius: { none: "0", DEFAULT: "2px", sm: "2px", full: "9999px" },
    extend: {
      transitionTimingFunction: { cine: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
      transitionDuration: { fast: "120ms", mid: "240ms", slow: "480ms" },
      letterSpacing: { label: "0.12em", wide2: "0.2em", kicker: "0.42em" },
      spacing: { 18: "72px" },
    },
  },
  plugins: [],
} satisfies Config;
