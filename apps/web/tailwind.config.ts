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
      warn: v("warn"),
      field: v("field"),
      chip: v("chip"),
      sunk: v("sunk"),
      on: v("on"),
      good: v("good"),
      bad: v("bad"),
      black: v("black"),
      white: v("white"),
      scrim: v("scrim"),
    },
    fontFamily: {
      // v4：界面统一用 Inter + 思源黑体；serif / display / mono 这些旧名字保留，指向同一套无衬线（界面不再用宋体和 Cinzel）
      // story：故事正文和游玩画面的片名、旁白用思源宋体（影院式）；logo：InPlay 字标里的斜体 Play
      serif: ["Inter", "'Noto Sans SC'", "system-ui", "sans-serif"],
      sans: ["Inter", "'Noto Sans SC'", "system-ui", "sans-serif"],
      display: ["Inter", "'Noto Sans SC'", "system-ui", "sans-serif"],
      logo: ["'Cormorant Garamond'", "serif"],
      mono: ["Inter", "'Noto Sans SC'", "system-ui", "sans-serif"],
      num: ["Inter", "'Noto Sans SC'", "system-ui", "sans-serif"],
      story: ["'Noto Serif SC'", "serif"],
    },
    fontSize: {
      "2xs": ["10px", { lineHeight: "1.5" }],
      xs: ["12px", { lineHeight: "1.5" }],
      sm: ["14px", { lineHeight: "1.6" }],
      base: ["16px", { lineHeight: "1.8" }],
      md: ["17px", { lineHeight: "1.9" }],
      // v4：大标题收小（ToB 界面不用海报式大字）
      lg: ["18px", { lineHeight: "1.6" }],
      xl: ["22px", { lineHeight: "1.4" }],
      "2xl": ["28px", { lineHeight: "1.25" }],
      "3xl": ["40px", { lineHeight: "1.15" }],
    },
    // v4：大圆角 + 轻量控件
    borderRadius: { none: "0", sm: "8px", DEFAULT: "12px", md: "14px", lg: "18px", xl: "22px", "2xl": "28px", full: "9999px" },
    extend: {
      transitionTimingFunction: { cine: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
      transitionDuration: { fast: "120ms", mid: "240ms", slow: "480ms" },
      letterSpacing: { label: "0.12em", wide2: "0.2em", kicker: "0.42em" },
      spacing: { 18: "72px" },
    },
  },
  plugins: [],
} satisfies Config;
