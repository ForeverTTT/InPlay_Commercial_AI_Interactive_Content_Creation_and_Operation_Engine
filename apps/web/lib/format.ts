// 数字和时间的显示：分母为 0 时显示"—"（工程架构设计 17.5 第 38 条）
export const pct = (v: number | null | undefined, digits = 0) =>
  v === null || v === undefined || Number.isNaN(v) ? "—" : `${(v * 100).toFixed(digits)}%`;

export const int = (v: number | null | undefined) => (v === null || v === undefined ? "—" : Math.round(v).toLocaleString("zh-CN"));

export const compact = (v: number) => (v >= 10000 ? `${(v / 10000).toFixed(1)}万` : v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v));

export function duration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return "—";
  const s = Math.round(ms / 1000);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

export const seconds = (ms: number | null | undefined) =>
  ms === null || ms === undefined ? "—" : `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)} 秒`;

export const ROMAN = ["Ⅰ", "Ⅱ", "Ⅲ", "Ⅳ"];
export const ACT_NAMES: Record<string, string> = { act1: "第一幕", act2: "第二幕", act3: "第三幕", act4: "第四幕" };
export const ENDING_LABEL: Record<string, string> = { good: "好", neutral: "中性", bad: "坏" };

export function timeAgo(iso: string): string {
  const d = (Date.now() - new Date(iso).getTime()) / 1000;
  if (d < 60) return "刚刚";
  if (d < 3600) return `${Math.floor(d / 60)} 分钟前`;
  if (d < 86400) return `${Math.floor(d / 3600)} 小时前`;
  return `${Math.floor(d / 86400)} 天前`;
}

/** 数据渐变（冷 → 暖）：占比从低到高（界面设计 4.1）。用主题变量混色，深浅模式自动换一套 */
const STOPS = ["var(--data-0)", "var(--data-1)", "var(--data-2)", "var(--data-3)"];
export function dataColor(t: number | null | undefined): string {
  if (t === null || t === undefined || Number.isNaN(t)) return "var(--line-2)";
  const x = Math.max(0, Math.min(1, t)) * (STOPS.length - 1);
  const i = Math.min(STOPS.length - 2, Math.floor(x));
  const f = Math.round((x - i) * 100);
  return `color-mix(in srgb, ${STOPS[i + 1]} ${f}%, ${STOPS[i]})`;
}

/** 罗马数字（Cinzel 用）：1 → I */
export function roman(n: number): string {
  const m: [number, string][] = [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
  let out = "";
  for (const [v, s] of m) while (n >= v) { out += s; n -= v; }
  return out;
}
