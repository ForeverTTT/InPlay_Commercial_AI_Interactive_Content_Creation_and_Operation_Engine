"use client";
// 分享这个结局：在浏览器里画一张 3:4 海报（结局剧照 + 结局名 + 你的路线 + 二维码），可以保存图片或复制链接
import { Copy, Download, Share2, X } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { LoadingRing } from "@/components/ui/Decor";
import { roman } from "@/lib/format";
import type { PNode } from "@/lib/player/engine";
import type { EndingInfo } from "./Screens";

const W = 1080, H = 1440, PAD = 84;
const SERIF = "'Noto Serif SC', serif";
const DISPLAY = "Cinzel, 'Noto Serif SC', serif";
const MONO = "'IBM Plex Mono', monospace";
const TONE: Record<string, { label: string; color: string }> = {
  good: { label: "GOOD ENDING · 好结局", color: "#9cbd84" },
  bad: { label: "BAD ENDING · 坏结局", color: "#e07a62" },
  neutral: { label: "OPEN ENDING · 中性结局", color: "#cfc6b5" },
};

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => resolve(null);
    im.src = src;
  });
}

/** 图片按 cover 方式铺满 */
function drawCover(ctx: CanvasRenderingContext2D, im: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const r = Math.max(w / im.naturalWidth, h / im.naturalHeight);
  const sw = w / r, sh = h / r;
  ctx.drawImage(im, (im.naturalWidth - sw) / 2, (im.naturalHeight - sh) * 0.35, sw, sh, x, y, w, h);
}

/** 单行文字：按宽度缩小字号，最小 min */
function fitFont(ctx: CanvasRenderingContext2D, text: string, weight: number, family: string, max: number, min: number, width: number) {
  let size = max;
  for (; size > min; size -= 2) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(text).width <= width) break;
  }
  ctx.font = `${weight} ${size}px ${family}`;
  return size;
}

/** 按宽度折行，最多 lines 行，超出加省略号 */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, lines: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const ch of Array.from(text)) {
    if (ctx.measureText(cur + ch).width > width) {
      out.push(cur);
      cur = ch;
      if (out.length === lines) break;
    } else cur += ch;
  }
  if (out.length < lines && cur) out.push(cur);
  if (out.length === lines && out.join("").length < Array.from(text).length) out[lines - 1] = out[lines - 1].slice(0, -1) + "…";
  return out;
}

const mmss = (ms: number) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

async function drawPoster(opts: { storyTitle: string; ending: PNode; info: EndingInfo; palette?: string[]; link: string }): Promise<string> {
  const { storyTitle, ending, info, palette, link } = opts;
  await Promise.all([`900 80px ${SERIF}`, `700 32px ${SERIF}`, `600 24px ${DISPLAY}`, `400 20px ${MONO}`]
    .map((f) => document.fonts.load(f).catch(() => undefined)));
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d")!;

  // 底：结局剧照（统一压暗调色）；没有图时用画风色
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, palette?.[0] ?? "#1e2a38");
  bg.addColorStop(1, "#07080a");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const im = ending.image_url ? await loadImage(ending.image_url) : null;
  if (im) {
    ctx.filter = "saturate(0.85) contrast(1.05) brightness(0.9)";
    drawCover(ctx, im, 0, 0, W, H * 0.72);
    ctx.filter = "none";
  }
  const fade = ctx.createLinearGradient(0, 0, 0, H);
  fade.addColorStop(0, "rgba(7,8,10,0.55)");
  fade.addColorStop(0.18, "rgba(7,8,10,0.05)");
  fade.addColorStop(0.5, "rgba(7,8,10,0.35)");
  fade.addColorStop(0.68, "rgba(7,8,10,0.92)");
  fade.addColorStop(1, "#07080a");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, W, H);

  // 顶部：字标 + 第几个结局
  ctx.strokeStyle = "#c9a35b"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(PAD + 16, PAD + 4, 16, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = "#c9a35b";
  ctx.beginPath(); ctx.moveTo(PAD + 11, PAD - 5); ctx.lineTo(PAD + 23, PAD + 4); ctx.lineTo(PAD + 11, PAD + 13); ctx.closePath(); ctx.fill();
  ctx.font = `700 30px ${DISPLAY}`; ctx.textBaseline = "middle"; ctx.fillStyle = "#ede5d5";
  ctx.fillText("INPLAY", PAD + 46, PAD + 5);
  ctx.font = `600 20px ${DISPLAY}`; ctx.fillStyle = "#d9b46c"; ctx.textAlign = "right";
  ctx.fillText(`THE END · ${roman(info.index)} / ${roman(info.total)}`, W - PAD, PAD + 5);
  ctx.textAlign = "left";

  // 结局名 + 类型
  let y = H * 0.6;
  const tone = TONE[ending.ending_type ?? "neutral"] ?? TONE.neutral;
  ctx.font = `500 20px ${MONO}`; ctx.fillStyle = tone.color;
  ctx.fillText(tone.label, PAD, y);
  y += 30;
  const size = fitFont(ctx, ending.title, 900, SERIF, 128, 64, W - PAD * 2);
  ctx.fillStyle = "#f3ecdf"; ctx.textBaseline = "top";
  ctx.fillText(ending.title, PAD, y);
  y += size + 26;
  const flare = ctx.createLinearGradient(PAD, 0, PAD + 520, 0);
  flare.addColorStop(0, "rgba(201,163,91,0.9)"); flare.addColorStop(1, "rgba(201,163,91,0)");
  ctx.fillStyle = flare; ctx.fillRect(PAD, y, 520, 2);
  y += 26;
  ctx.font = `700 34px ${SERIF}`; ctx.fillStyle = "#ede5d5";
  ctx.fillText(`《${storyTitle}》`, PAD - 14, y);
  y += 58;
  ctx.font = `400 26px ${SERIF}`; ctx.fillStyle = "#bdb4a3";
  const stat = info.share !== null
    ? `我和 ${Math.round(info.share * 100)}% 的玩家走到了这里 · 用时 ${mmss(info.elapsedMs)}`
    : `用时 ${mmss(info.elapsedMs)} · 经过 ${info.route.length} 个场景`;
  ctx.fillText(stat, PAD, y);
  y += 62;

  // 我的路线
  ctx.font = `600 18px ${DISPLAY}`; ctx.fillStyle = "#8d8577";
  ctx.fillText("MY CUT · 我的路线", PAD, y);
  y += 34;
  ctx.font = `400 24px ${SERIF}`; ctx.fillStyle = "#cfc6b5";
  for (const line of wrap(ctx, info.route.map((r) => r.title).join(" → "), W - PAD * 2, 2)) {
    ctx.fillText(line, PAD, y);
    y += 38;
  }

  // 底部：二维码 + 说明
  const qr = await QRCode.toDataURL(link, { margin: 1, width: 184, color: { dark: "#07080a", light: "#f3ecdf" } });
  const qrIm = await loadImage(qr);
  const qy = H - PAD - 184;
  ctx.fillStyle = "rgba(201,163,91,0.5)"; ctx.fillRect(0, qy - 40, W, 1);
  if (qrIm) ctx.drawImage(qrIm, W - PAD - 184, qy, 184, 184);
  ctx.textBaseline = "top";
  ctx.font = `900 40px ${SERIF}`; ctx.fillStyle = "#ede5d5";
  ctx.fillText("扫码，走一条你自己的路", PAD, qy + 18);
  ctx.font = `400 24px ${SERIF}`; ctx.fillStyle = "#a59c8b";
  ctx.fillText("每一幕，都由你决定", PAD, qy + 82);
  ctx.font = `400 18px ${MONO}`; ctx.fillStyle = "#6f685c";
  ctx.fillText("InPlay · 故事由 AI 辅助生成", PAD, qy + 140);
  return c.toDataURL("image/png");
}

export function SharePoster({ storyId, storyTitle, ending, info, palette, onClose, onCopied }:
  { storyId: string; storyTitle: string; ending: PNode; info: EndingInfo; palette?: string[]; onClose: () => void; onCopied: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const link = `${typeof window !== "undefined" ? window.location.origin : ""}/play/${storyId}?src=link`;

  useEffect(() => {
    let alive = true;
    drawPoster({ storyTitle, ending, info, palette, link }).then((u) => alive && setUrl(u)).catch(() => alive && setFailed(true));
    return () => { alive = false; };
  }, [storyTitle, ending, info, palette, link]);

  const fileName = `InPlay-${storyTitle}-${ending.title}.png`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); onCopied(); } catch { window.prompt("复制分享链接", link); }
  };
  const share = async () => {
    if (!url) return;
    try {
      const blob = await (await fetch(url)).blob();
      const file = new File([blob], fileName, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: storyTitle, url: link });
      else await navigator.share({ title: storyTitle, url: link });
    } catch { /* 用户取消 */ }
  };
  const canShare = typeof navigator !== "undefined" && !!navigator.share;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center gap-10 bg-[rgba(var(--scrim-rgb),0.82)] backdrop-blur-[8px] fade-in"
      role="dialog" aria-label="分享这个结局" onClick={(e) => { e.stopPropagation(); onClose(); }}>
      <div className="flex items-center gap-10" onClick={(e) => e.stopPropagation()}>
        <div className="relative flex h-[min(78vh,760px)] items-center justify-center" style={{ aspectRatio: "3 / 4" }}>
          {url
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={url} alt={`${storyTitle} · ${ending.title} 分享海报`} className="h-full w-full rise" style={{ boxShadow: "0 0 0 1px var(--line-2), 0 40px 90px rgba(0,0,0,0.6)" }} />
            : failed
              ? <p className="text-sm text-t3">海报生成失败，可以直接复制链接分享</p>
              : <div className="flex flex-col items-center gap-4"><LoadingRing size={44} /><span className="text-sm text-t3">正在生成海报…</span></div>}
        </div>
        <div className="flex w-[260px] flex-col gap-3.5">
          <span className="kicker">SHARE · 分享</span>
          <h2 className="m-0 font-serif text-2xl text-t1" style={{ fontWeight: 900, letterSpacing: "0.06em" }}>分享这个结局</h2>
          <p className="m-0 mb-3 text-sm leading-relaxed text-t3">海报上有二维码，朋友扫码就能从头玩这个故事，走出自己的结局。</p>
          {url
            ? <a href={url} download={fileName} className="btn-gold h-12 gap-2.5 px-5 text-[15px]"><Download size={16} strokeWidth={1.75} />保存海报</a>
            : <button type="button" disabled className="btn-gold h-12 gap-2.5 px-5 text-[15px] opacity-50"><Download size={16} strokeWidth={1.75} />保存海报</button>}
          {canShare && url && <button type="button" onClick={share} className="btn-glass h-12 gap-2.5 px-5 text-sm"><Share2 size={15} strokeWidth={1.5} />发送给朋友</button>}
          <button type="button" onClick={copy} className="btn-glass h-12 gap-2.5 px-5 text-sm"><Copy size={15} strokeWidth={1.5} />复制链接</button>
          <button type="button" onClick={onClose} className="mt-2 inline-flex items-center gap-2 self-start text-sm text-t3 hover:text-t1"><X size={14} />关闭</button>
        </div>
      </div>
    </div>
  );
}
