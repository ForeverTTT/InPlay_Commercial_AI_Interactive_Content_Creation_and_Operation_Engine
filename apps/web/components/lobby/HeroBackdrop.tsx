"use client";
// 首屏背景：社区精选故事的场景图，缓慢推镜，每 12 秒交叉淡化换一张；叠加底部渐变和暗角
import { useEffect, useState } from "react";

export function HeroBackdrop({ images }: { images: string[] }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (images.length < 2) return;
    const t = setInterval(() => setI((x) => (x + 1) % images.length), 12000);
    return () => clearInterval(t);
  }, [images.length]);
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden bg-bg0">
      {images.length === 0 && <div className="absolute inset-0 contour" />}
      {images.map((src, k) => (
        <div key={src} className="absolute inset-0 transition-opacity ease-cine" style={{ opacity: k === i ? 0.55 : 0, transitionDuration: "1600ms" }}>
          {k === i && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt="" className="kenburns h-full w-full object-cover" />
          )}
        </div>
      ))}
      <div className="absolute inset-0 vignette" />
      {/* 标题和输入框在左侧：左边压暗，保证文字在任何封面上都清楚 */}
      <div className="absolute inset-y-0 left-0 w-3/4" style={{ background: "linear-gradient(to right, var(--scrim), transparent)" }} />
      <div className="absolute inset-x-0 bottom-0 h-2/3 fade-bottom" />
      <div className="absolute inset-x-0 top-0 h-40" style={{ background: "linear-gradient(to top, transparent, var(--bg-0))", opacity: 0.6 }} />
    </div>
  );
}
