"use client";
// 质感和装饰：胶片颗粒 + 暗角、选中角标、占位微光、空状态、画风色块、细线趋势图、游客头像
import clsx from "clsx";
import type { ReactNode } from "react";

/** 全页胶片颗粒和暗角（界面设计 4.4）：深色 overlay 0.10、浅色 multiply 0.08，盖在最上面但不挡点击 */
export function GrainOverlay() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[80]">
      <div className="absolute inset-0 vignette" />
      <svg className="absolute inset-0 h-full w-full" style={{ opacity: "var(--grain-op)", mixBlendMode: "var(--grain-mode)" as never }}>
        <filter id="grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#grain)" />
      </svg>
    </div>
  );
}

/** 选中态用四个角的暗金折角线（像瞄准框），不用整圈高亮描边（界面设计 4.3） */
export function CornerMarks({ show = true, size = 10, color = "var(--gold)", inset = -1 }: { show?: boolean; size?: number; color?: string; inset?: number }) {
  const s = { width: size, height: size, borderColor: color };
  const base = "pointer-events-none absolute transition-opacity duration-fast";
  return (
    <span aria-hidden className={clsx(show ? "opacity-100" : "opacity-0")}>
      <span className={clsx(base, "border-l border-t")} style={{ ...s, left: inset, top: inset }} />
      <span className={clsx(base, "border-r border-t")} style={{ ...s, right: inset, top: inset }} />
      <span className={clsx(base, "border-b border-l")} style={{ ...s, left: inset, bottom: inset }} />
      <span className={clsx(base, "border-b border-r")} style={{ ...s, right: inset, bottom: inset }} />
    </span>
  );
}

/** 加载圆环：暗金弧线绕圈（系统开启"减少动态效果"时变成慢速呼吸） */
export function LoadingRing({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <svg role="progressbar" aria-label="加载中" width={size} height={size} viewBox="0 0 48 48" className={clsx("loading-ring", className)}>
      <circle cx="24" cy="24" r="20" fill="none" style={{ stroke: "var(--line-2)" }} strokeWidth="2" />
      <circle cx="24" cy="24" r="20" fill="none" style={{ stroke: "var(--gold)", filter: "drop-shadow(0 0 4px var(--gold))" }}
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
      <div className="h-px w-16 bg-line" />
      <p className="font-serif text-lg text-t2">{title}</p>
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
      <polyline points={pts} fill="none" stroke={color} strokeWidth={1.2} strokeLinejoin="round" />
    </svg>
  );
}

/** 用户头像：用昵称首字生成的暗金字母头像（方形细边框）；英文名取首字母大写，用 Cinzel */
export function GuestAvatar({ name, size = 32 }: { name: string; size?: number }) {
  const ch = ([...(name || "").replace(/^(旅人|InPlay)\s*/, "").trim()][0] || "旅").toUpperCase();
  const latin = /^[A-Z]$/.test(ch);
  return (
    <span className={clsx("inline-flex items-center justify-center text-goldtext", latin ? "font-display" : "font-serif")}
      style={{ width: size, height: size, fontSize: size * 0.45, fontWeight: 700, boxShadow: "0 0 0 1px var(--gold)" }}>
      {/^\d/.test(ch) ? "旅" : ch}
    </span>
  );
}

/** 方形头像（细边框，不用圆形） */
export function Portrait({ url, name, size = 32, palette }: { url?: string | null; name: string; size?: number; palette?: string[] }) {
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={name} width={size} height={size} className="border border-line object-cover" style={{ width: size, height: size }} />
  ) : (
    <ArtPlaceholder palette={palette} seed={name} className="border border-line" shimmer={false} />
  );
}
