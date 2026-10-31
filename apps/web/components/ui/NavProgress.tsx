"use client";
// 换页进度条：点站内链接的瞬间在页面顶部出现一条暗金进度条，新页面出来后消失。
// 开发模式下第一次打开某个页面要现场编译几秒，没有这条进度条看起来就像"点了没反应"；正式部署时换页很快，几乎看不到它。
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

export function NavProgress() {
  const path = usePathname();
  const search = useSearchParams();
  const [active, setActive] = useState(false);
  const [width, setWidth] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement).closest("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const href = a.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("mailto:")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return; // 同一页（含页内锚点）
      setActive(true);
      setWidth(12);
      if (timer.current) clearInterval(timer.current);
      timer.current = setInterval(() => setWidth((w) => (w < 85 ? w + (90 - w) * 0.08 : w)), 200);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  // 地址变了 = 新页面已经出来：走满后淡出
  useEffect(() => {
    if (!active) return;
    if (timer.current) clearInterval(timer.current);
    setWidth(100);
    const t = setTimeout(() => { setActive(false); setWidth(0); }, 260);
    return () => clearTimeout(t);
  }, [path, search]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[2px]" style={{ opacity: active ? 1 : 0, transition: "opacity 240ms" }}>
      <div className="h-full bg-gold" style={{ width: `${width}%`, boxShadow: "0 0 10px var(--gold)", transition: "width 200ms ease-out" }} />
    </div>
  );
}
