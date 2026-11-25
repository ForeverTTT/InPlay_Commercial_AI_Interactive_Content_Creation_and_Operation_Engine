"use client";
// 装饰：选中框、加载圆环、占位微光、空状态、画风色块、细线趋势图、头像（v4 不再有胶片颗粒和暗角）
import clsx from "clsx";
import type { ReactNode } from "react";

/** v3 的全页胶片颗粒和暗角：v4 停用（tokens 里 --grain-op 为 0），组件保留以免改动调用处 */
export function GrainOverlay() {
  return null;
}

/** 选中态（v4）：一圈主色细框，圆角跟随父元素（原来的四角折线已停用，参数保留） */
export function CornerMarks({ show = true, color = "var(--gold)", inset = -1 }: { show?: boolean; size?: number; color?: string; inset?: number }) {
  return (
    <span aria-hidden className={clsx("pointer-events-none absolute transition-opacity duration-fast", show ? "opacity-100" : "opacity-0")}
      style={{ inset, borderRadius: "inherit", boxShadow: `0 0 0 2px ${color}` }} />
  );
}

/** 加载圆环：暗金弧线绕圈（系统开启"减少动态效果"时变成慢速呼吸） */
export function LoadingRing({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <svg role="progressbar" aria-label="加载中" width={size} height={size} viewBox="0 0 48 48" className={clsx("loading-ring", className)}>
      <circle cx="24" cy="24" r="20" fill="none" style={{ stroke: "var(--line-2)" }} strokeWidth="2" />
      <circle cx="24" cy="24" r="20" fill="none" style={{ stroke: "var(--teal)" }}
        strokeWidth="2" strokeLinecap="round" strokeDasharray="34 92" />
    </svg>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx("shimmer rounded-sm", className)} />;
}

export function EmptyState({ title, children, className }: { title: string; children?: ReactNode; className?: string }) {
  return (
    <div className={clsx("flex flex-col items-center justify-center gap-4 py-16 text-center", className)}>
      <p className="text-lg font-medium text-t2">{title}</p>
      {children}
    </div>
  );
}

/** 和画风同色调的模糊色块：图片生成前的占位 */
export function ArtPlaceholder({ palette, seed = "", className, shimmer = true }: { palette?: string[]; seed?: string; className?: string; shimmer?: boolean }) {
  // 画风色板来自故事设定；没有时用 tokens 里的数据色
  const cols = palette?.length ? palette : ["var(--data-0)", "var(--data-1)", "var(--gold)"];
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const a = cols[h % cols.length];
  const b = cols[(h >> 3) % cols.length];
  const ang = h % 360;
  const alpha = (c: string, p: number) => `color-mix(in srgb, ${c} ${p}%, transparent)`;
  return (
    <div className={clsx("relative overflow-hidden", shimmer && "shimmer", className)}
      style={{ background: `linear-gradient(${ang}deg, ${alpha(a, 33)}, ${alpha(b, 20)} 60%, var(--bg-2))` }}>
      <div className="absolute inset-0" style={{ background: `radial-gradient(circle at ${30 + (h % 40)}% ${30 + ((h >> 5) % 40)}%, ${alpha(b, 33)}, transparent 60%)`, filter: "blur(18px)" }} />
    </div>
  );
}

/** 细线趋势图（7 天） */
export function Sparkline({ data, width = 96, height = 24, color = "var(--teal)" }: { data: number[]; width?: number; height?: number; color?: string }) {
  const max = Math.max(1, ...data);
  const step = data.length > 1 ? width / (data.length - 1) : width;
  const pts = data.map((v, i) => `${(i * step).toFixed(1)},${(height - 2 - (v / max) * (height - 4)).toFixed(1)}`).join(" ");
  return (
    <svg width={width} height={height} className="overflow-visible">
      <polygon points={`0,${height} ${pts} ${width},${height}`} style={{ fill: `color-mix(in srgb, ${color} 16%, transparent)` }} />
      <polyline points={pts} fill="none" stroke={color} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/** 用户头像：用昵称首字生成的圆形字母头像（主色实底）；英文名取首字母大写 */
export function GuestAvatar({ name, size = 32 }: { name: string; size?: number }) {
  const ch = ([...(name || "").replace(/^(旅人|InPlay)\s*/, "").trim()][0] || "旅").toUpperCase();
  const latin = /^[A-Z]$/.test(ch);
  return (
    <span className={clsx("inline-flex shrink-0 items-center justify-center rounded-full", latin ? "font-display" : "font-serif")}
      style={{ width: size, height: size, fontSize: size * 0.4, fontWeight: 600, background: "var(--gold)", color: "var(--btn-ink)" }}>
      {/^\d/.test(ch) ? "旅" : ch}
    </span>
  );
}

/** 角色头像：圆角方形 */
export function Portrait({ url, name, size = 32, palette }: { url?: string | null; name: string; size?: number; palette?: string[] }) {
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={name} width={size} height={size} className="rounded-[10px] object-cover" style={{ width: size, height: size }} />
  ) : (
    <ArtPlaceholder palette={palette} seed={name} className="rounded-[10px]" shimmer={false} />
  );
}
