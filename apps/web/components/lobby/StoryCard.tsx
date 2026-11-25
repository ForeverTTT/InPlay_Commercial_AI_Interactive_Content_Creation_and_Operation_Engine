"use client";
// 作品卡片（界面设计 v4）：玻璃卡片，上面是剧照，下面是场记信息、片名、简介和结局数；悬停时上浮、剧照放大
import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useRef } from "react";
import { ArtPlaceholder } from "@/components/ui/Decor";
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

export function StoryCard({ card, extra, href, stats = true, reel, rank, highlight = false, cta = "PLAY", label }:
  { card: CommunityCard; extra?: React.ReactNode; href?: string; stats?: boolean; reel?: number; rank?: string; highlight?: boolean;
    /** 卡片右下角的提示词，和按钮的读屏名称（"我玩过的"里是查看记录） */
    cta?: string; label?: string }) {
  const router = useRouter();
  const cover = useRef<HTMLDivElement>(null);
  const target = href ?? `/play/${card.id}?src=community`;
  return (
    <button onClick={() => zoomTo(cover.current, card.cover_url, target, router.push)}
      className={clsx("panel group relative flex h-full w-full flex-col p-2 text-left transition-[transform,box-shadow] duration-mid ease-cine hover:-translate-y-1",
        highlight && "!border-[color-mix(in_srgb,var(--gold)_30%,transparent)]")} aria-label={label ?? `游玩 ${card.title}`}>
      <div ref={cover} className="relative h-[170px] w-full overflow-hidden rounded-[15px] bg-bg2">
        {card.cover_url
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={card.cover_url} alt="" loading="lazy" className="photo h-full w-full object-cover transition-transform duration-slow ease-cine group-hover:scale-[1.05]" />
          : <ArtPlaceholder seed={card.id} className="h-full w-full" shimmer={false} />}
        {rank && <span className="absolute left-2.5 top-2.5 rounded-full bg-[rgba(255,255,255,0.86)] px-2 py-0.5 text-[11px] font-semibold text-[#141b2d]">{rank}</span>}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 px-2 pb-2 pt-3">
        {reel !== undefined && (
          <span className="text-xs text-t3">REEL {String(reel).padStart(2, "0")}{card.minutes ? ` · ${String(card.minutes).padStart(2, "0")}:00` : ""}</span>
        )}
        <h3 className="m-0 text-[15px] font-semibold leading-snug text-t1">{card.title}</h3>
        {card.logline && <p className="m-0 line-clamp-3 text-[13px] leading-[1.7] text-t2">{card.logline}</p>}
        <span className="mt-auto flex items-baseline justify-between gap-3 pt-1 text-xs text-t3">
          <span className="min-w-0 truncate">
            {card.endings ? `${card.endings} 个结局` : ""}
            {stats && card.plays ? ` · ${compact(card.plays)} 游玩` : ""}
          </span>
          <span className="shrink-0 whitespace-nowrap font-medium text-t1">{cta} ›</span>
        </span>
      </div>
      {extra}
    </button>
  );
}
