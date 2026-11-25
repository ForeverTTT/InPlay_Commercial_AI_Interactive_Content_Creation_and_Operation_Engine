"use client";
// 公共部件（界面设计 v4）：字标、深浅切换、剧照、单行片名、区块标题
import clsx from "clsx";
import Link from "next/link";
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useTheme } from "@/lib/theme";

/** 播放标记：主色圆角方块 + 反白三角 */
export function LogoMark({ size = 22 }: { size?: number; glow?: boolean }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 26 26" className="shrink-0">
      <rect width="26" height="26" rx="8" style={{ fill: "var(--gold)" }} />
      <path d="M10.5 8.2 L18 13 L10.5 17.8 Z" style={{ fill: "var(--btn-ink)" }} />
    </svg>
  );
}

/** InPlay 字标：播放标记 + 无衬线字；只用于品牌位置 */
export function Wordmark({ size = 22, href = "/", className }: { size?: number; href?: string | null; className?: string }) {
  const inner = (
    <>
      <LogoMark size={Math.round(size * 1.3)} />
      <span style={{ fontSize: size * 0.85, fontWeight: 600, lineHeight: 1, letterSpacing: "-0.01em" }}>InPlay</span>
    </>
  );
  const cls = clsx("inline-flex items-center gap-2.5 text-t1", className);
  return href ? <Link href={href} aria-label="InPlay 首页" className={clsx(cls, "transition-opacity hover:opacity-80")}>{inner}</Link> : <span className={cls}>{inner}</span>;
}

/** 深浅切换：深色显示太阳（切到浅色），浅色显示月亮 */
export function ThemeToggle({ size = 40 }: { size?: number }) {
  const { theme, toggle } = useTheme();
  const toLight = theme === "dark";
  return (
    <button type="button" onClick={toggle} aria-label={toLight ? "切换到浅色模式" : "切换到深色模式"} title={toLight ? "浅色模式" : "深色模式"}
      className="btn-glass shrink-0 text-t2" style={{ width: size, height: size }}>
      <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
        {toLight
          ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>
          : <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />}
      </svg>
    </button>
  );
}

/** 剧照：统一调色（--photo 滤镜 + 青 / 琥珀调色层）；没有图时显示底色 */
export function Photo({ src, alt = "", className, imgClassName, position, grayscale, style }:
  { src?: string | null; alt?: string; className?: string; imgClassName?: string; position?: string; grayscale?: boolean; style?: CSSProperties }) {
  // 外面已经给了 absolute / fixed 定位时不能再加 relative（Tailwind 里 relative 排在后面，会覆盖掉，容器高度就塌成 0）
  const positioned = /\b(absolute|fixed|sticky)\b/.test(className ?? "");
  return (
    <div className={clsx(!positioned && "relative", "overflow-hidden bg-bg2", className)} style={style}>
      {src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} className={clsx("photo absolute inset-0 h-full w-full object-cover", imgClassName)}
          style={{ objectPosition: position, filter: grayscale ? "var(--photo) grayscale(0.7)" : undefined }} />
      )}
      <div className="grade" />
    </div>
  );
}

/** 区块标题：灰色小标题 → 中文标题（v4 无衬线、字号收小） */
export function SectionTitle({ kicker, title, as: Tag = "h2", size = 44, id, children }:
  { kicker: string; title: ReactNode; as?: "h1" | "h2" | "h3"; size?: number; id?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="kicker">{kicker}</span>
      <Tag id={id} className="m-0 text-t1" style={{ fontSize: Math.max(22, Math.round(size * 0.56)), fontWeight: 600, lineHeight: 1.25, letterSpacing: "-0.01em" }}>{title}</Tag>
      {children}
    </div>
  );
}

/**
 * 片名固定一行（界面设计 4.2）：字号 = clamp(min, 宽度 / (字数 × 1.05), max)；超出省略，完整名字放进 title。
 * 用 ResizeObserver 按真实宽度计算，窗口变化时重新算。
 */
export function FitTitle({ text, max = 84, min = 48, as: Tag = "h3", className, style }:
  { text: string; max?: number; min?: number; as?: "h1" | "h2" | "h3"; className?: string; style?: CSSProperties }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const [size, setSize] = useState(max);
  useLayoutEffect(() => {
    const el = ref.current?.parentElement;
    if (!el) return;
    const n = Math.max(1, Array.from(text).length);
    const calc = () => setSize(Math.max(min, Math.min(max, Math.floor(el.clientWidth / (n * 1.05)))));
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, max, min]);
  return (
    <Tag ref={ref} title={text} className={clsx("m-0 overflow-hidden text-ellipsis whitespace-nowrap font-serif text-t1", className)}
      style={{ fontSize: size, fontWeight: 600, lineHeight: 1.15, letterSpacing: "-0.02em", ...style }}>
      {text}
    </Tag>
  );
}
