"use client";
// 海报卡片 2:3（界面设计 5.2）：剧照调色、左上角场记信息、底部宋体片名；悬停时封面放大到 1.04、四角暗金角标、浮出简介和 PLAY ›
// 海报上的文字固定用浅色（叠在剧照暗部），深浅主题都一样
import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useRef } from "react";
import { ArtPlaceholder, CornerMarks } from "@/components/ui/Decor";
import { compact } from "@/lib/format";
import type { CommunityCard } from "@/lib/types";

export const COVER_KEY = "inplay.transition.cover";

/** 封面放大成全屏，再进入游玩（共享元素过渡的近似实现） */
export function zoomTo(el: HTMLElement | null, cover: string | null, href: string, push: (h: string) => void) {
  if (!el || !cover || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return push(href);
  try { sessionStorage.setItem(COVER_KEY, cover); } catch { /* 忽略 */ }
  const r = el.getBoundingClientRect();
  document.getElementById("inplay-zoom")?.remove();
  const img = document.createElement("img");
  img.id = "inplay-zoom";
  img.src = cover;
  Object.assign(img.style, {
    position: "fixed", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`,
    objectFit: "cover", zIndex: "85", transition: "all 480ms cubic-bezier(0.2, 0.8, 0.2, 1)",
  });
  document.body.appendChild(img);
  requestAnimationFrame(() => {
    Object.assign(img.style, { left: "0px", top: "0px", width: "100vw", height: "100vh" });
  });
  setTimeout(() => push(href), 460);
  setTimeout(() => img.remove(), 15000); // 兜底：游玩页面挂载时会主动移除
}

export function StoryCard({ card, extra, href, stats = true, reel, highlight = false, cta = "PLAY", label }:
  { card: CommunityCard; extra?: React.ReactNode; href?: string; stats?: boolean; reel?: number; highlight?: boolean;
    /** 悬停时右下角的提示词，和按钮的读屏名称（"我玩过的"里是查看记录） */
    cta?: string; label?: string }) {
  const router = useRouter();
  const cover = useRef<HTMLDivElement>(null);
  const target = href ?? `/play/${card.id}?src=community`;
  return (
    <button onClick={() => zoomTo(cover.current, card.cover_url, target, router.push)}
      className="group relative block w-full text-left" aria-label={label ?? `游玩 ${card.title}`}>
      <div ref={cover} className="relative aspect-[2/3] overflow-hidden bg-bg2"
        style={{ boxShadow: `0 0 0 1px ${highlight ? "var(--gold)" : "var(--line-2)"}, 0 30px 60px var(--shadow)` }}>
        {card.cover_url
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={card.cover_url} alt="" loading="lazy" className="photo h-full w-full object-cover transition-transform duration-mid ease-cine group-hover:scale-[1.04]" />
          : <ArtPlaceholder seed={card.id} className="h-full w-full" shimmer={false} />}
        <div className="grade" />
        <div className="absolute inset-0" style={{ background: "linear-gradient(to bottom, rgba(7,8,10,0) 40%, rgba(7,8,10,0.94) 100%)" }} />
        {reel !== undefined && (
          <span className="absolute left-[18px] top-4 font-mono text-[10px]" style={{ letterSpacing: "0.16em", color: "#d9d0bf" }}>
            REEL {String(reel).padStart(2, "0")}{card.minutes ? ` · ${String(card.minutes).padStart(2, "0")}:00` : ""}
          </span>
        )}
        <div className="absolute inset-x-[18px] bottom-[18px] flex flex-col gap-2">
          <h3 className="font-serif text-[22px] leading-snug" style={{ fontWeight: 900, letterSpacing: "0.04em", color: "#f3ecdf" }}>{card.title}</h3>
          <div className="grid grid-rows-[0fr] opacity-0 transition-all duration-mid ease-cine group-hover:grid-rows-[1fr] group-hover:opacity-100">
            <div className="overflow-hidden">
              {card.logline && <p className="line-clamp-2 text-[13px] leading-[1.7]" style={{ color: "#c9c0ae" }}>{card.logline}</p>}
            </div>
          </div>
          <span className="flex items-baseline justify-between gap-3 font-mono text-[11px]" style={{ letterSpacing: "0.06em", color: "#a59c8b" }}>
            <span className="min-w-0 truncate">
              {card.endings ? `${card.endings} 个结局` : ""}
              {stats && card.plays ? ` · ${compact(card.plays)} 游玩` : ""}
            </span>
            <span className={clsx("shrink-0 whitespace-nowrap transition-opacity duration-fast", highlight ? "opacity-100" : "opacity-0 group-hover:opacity-100")}
              style={{ color: "#e3c27f", letterSpacing: "0.16em" }}>{cta} ›</span>
          </span>
        </div>
      </div>
      <span className="absolute inset-0 opacity-0 transition-opacity duration-fast group-hover:opacity-100">
        <CornerMarks size={14} inset={-6} color="var(--gold-text)" />
      </span>
      {extra}
    </button>
  );
}
