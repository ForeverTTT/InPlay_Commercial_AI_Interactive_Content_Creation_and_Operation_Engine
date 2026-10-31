"use client";
// 发布成功：屏幕中央一条横幅，衬线字"已发布"，三个选项；3 秒后淡出（鼠标停在上面时不消失）
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

export function PublishedBanner({ storyId, versionNo, onClose, onData }: { storyId: string; versionNo: number; onClose: () => void; onData: () => void }) {
  const router = useRouter();
  const [fading, setFading] = useState(false);
  const [copied, setCopied] = useState(false);
  const hover = useRef(false);
  useEffect(() => {
    const t = setInterval(() => {
      if (!hover.current) {
        setFading(true);
        setTimeout(onClose, 480);
        clearInterval(t);
      }
    }, 3000);
    return () => clearInterval(t);
  }, [onClose]);
  const link = typeof window !== "undefined" ? `${window.location.origin}/play/${storyId}?src=link` : "";
  return (
    <div className="pointer-events-none fixed inset-0 z-[65] flex items-center justify-center">
      <div onMouseEnter={() => { hover.current = true; }} onMouseLeave={() => { hover.current = false; }}
        className="pointer-events-auto w-full glass border-x-0 !border-y-[color-mix(in_srgb,var(--gold)_60%,transparent)] py-10 text-center transition-opacity duration-slow rise"
        style={{ opacity: fading ? 0 : 1 }}>
        <span className="tag">第 {versionNo} 版</span>
        <h2 className="mt-2 font-serif text-2xl text-goldtext">已发布</h2>
        <div className="mt-6 flex justify-center gap-10 text-sm">
          <button className="text-t1 hover:text-goldtext" onClick={async () => {
            try { await navigator.clipboard.writeText(link); setCopied(true); } catch { window.prompt("复制分享链接", link); }
          }}>{copied ? "已复制" : "复制分享链接"}</button>
          <button className="text-t1 hover:text-goldtext" onClick={() => router.push("/")}>去大厅看看</button>
          <button className="text-t1 hover:text-goldtext" onClick={() => { onData(); onClose(); }}>查看数据</button>
        </div>
        <p className="num mt-4 text-xs text-t3">{link}</p>
      </div>
    </div>
  );
}
