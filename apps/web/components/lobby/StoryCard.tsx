"use client";
// 竖版海报卡片（2:3）：悬停时封面 240ms 放大到 1.04、四角出现暗金角标、底部浮出简介和数据
import { useRouter } from "next/navigation";
import { useRef } from "react";
import { ArtPlaceholder, CornerMarks } from "@/components/ui/Decor";
import { compact, pct } from "@/lib/format";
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

export function StoryCard({ card, extra, href, stats = true }: { card: CommunityCard; extra?: React.ReactNode; href?: string; stats?: boolean }) {
  const router = useRouter();
  const cover = useRef<HTMLDivElement>(null);
  const target = href ?? `/play/${card.id}?src=community`;
  return (
    <button onClick={() => zoomTo(cover.current, card.cover_url, target, router.push)}
      className="group relative block w-full text-left" aria-label={`游玩 ${card.title}`}>
      <div ref={cover} className="relative aspect-[2/3] overflow-hidden border border-line bg-bg2">
        {card.cover_url
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={card.cover_url} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-mid ease-cine group-hover:scale-[1.04]" />
          : <ArtPlaceholder seed={card.id} className="h-full w-full" shimmer={false} />}
        <div className="absolute inset-x-0 bottom-0 h-3/5 fade-bottom" />
        <div className="absolute inset-x-0 bottom-0 p-4">
          <h3 className="font-serif text-lg leading-snug text-t1">{card.title}</h3>
          <div className="grid grid-rows-[0fr] opacity-0 transition-all duration-mid ease-cine group-hover:grid-rows-[1fr] group-hover:opacity-100">
            <div className="overflow-hidden">
              {card.logline && <p className="mt-2 line-clamp-2 text-sm text-t2">{card.logline}</p>}
              {stats && (
                <p className="num mt-2 text-xs text-t3">
                  游玩 {compact(card.plays)} · 完成率 {pct(card.completion_rate)} · 约 {card.minutes || 5} 分钟
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
      <span className="absolute inset-0 opacity-0 transition-opacity duration-fast group-hover:opacity-100">
        <CornerMarks size={14} inset={-5} />
      </span>
      {extra}
    </button>
  );
}
