// 产品介绍片（Intro）的公共部件：颜色、字体、动效小工具、光标、应用窗口、AI 元素、字幕、模块标题
import React, { useEffect, useState } from "react";
import { AbsoluteFill, continueRender, delayRender, Img, interpolate, staticFile } from "remotion";
import timeline from "./timeline.json";

export const FPS = 30;
export const C = {
  frame: "#d3d8e1",
  ink: "#161c2b",
  ink2: "#4b5467",
  ink3: "#7a8396",
  ink4: "#a7aebc",
  navy: "#141b2d",
  blue: "#5b84f5",
  good: "#4f9578",
  bad: "#c0625f",
  warn: "#b08442",
  line: "rgba(22,28,43,0.08)",
  dark: "#0d111b",
  paper: "#f6f6f3",
};
export const SANS = "Inter, 'Noto Sans SC', system-ui, sans-serif";
export const SERIF = "'Noto Serif SC', serif";
export const LOGO = "'Cormorant Garamond', serif";
export const AI = "linear-gradient(120deg,#f6b4d8 0%,#c4b6ff 48%,#9ccffb 100%)";

// ---------- 动效小工具 ----------
export const p = (f: number, a: number, b: number) => interpolate(f, [a, b], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
export const ease = (t: number) => 1 - Math.pow(1 - t, 3);
export const inOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const rise = (f: number, a: number, len = 12, d = 24): React.CSSProperties => {
  const t = ease(p(f, a, a + len));
  return { opacity: t, transform: `translateY(${(1 - t) * d}px)` };
};
export const pop = (f: number, a: number, len = 10): React.CSSProperties => {
  const t = p(f, a, a + len);
  const s = t < 1 ? 0.9 + 0.13 * Math.sin(t * Math.PI * 0.8) + 0.1 * t : 1;
  return { opacity: Math.min(1, t * 2), transform: `scale(${Math.min(s, 1.03)})` };
};
export const count = (f: number, a: number, b: number, to: number) => Math.round(to * ease(p(f, a, b)));
export const gen = (name: string) => staticFile(`gen/${name}`);
export const shot = (name: string) => staticFile(`shots/${name}`);

// ---------- 时间轴：每个镜头的帧范围和配音里每个词的时间 ----------
type Word = { w: string; at: number; end: number };
type ShotT = { shot: number; from: number; frames: number; text: string; vo: { src: string; from: number; speech: number }; words: Word[] };
export const TL = timeline as { fps: number; total: number; shots: ShotT[] };
export const shotT = (n: number) => TL.shots[n - 1];
/** 某个镜头里，配音念到第 k 次出现的某个词时，对应镜头内的帧（找不到时返回 fallback） */
export function wordAt(n: number, word: string, fallback = 0, k = 0): number {
  const s = shotT(n);
  const lead = s.vo.from - s.from;
  const hits = s.words.filter((x) => x.w.toLowerCase().replace(/[^a-z']/g, "") === word.toLowerCase());
  return hits[k] ? lead + hits[k].at : fallback;
}

// ---------- 字体：Google Fonts，渲染前等字体加载完 ----------
const FONT_CSS = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+SC:wght@400;500;600;700&family=Noto+Serif+SC:wght@500;700&family=Cormorant+Garamond:ital,wght@1,500;1,600&display=block";
export const Fonts: React.FC = () => {
  const [handle] = useState(() => delayRender("fonts"));
  useEffect(() => {
    let released = false;
    const continueRender_ = (h: number) => { if (!released) { released = true; continueRender(h); } };
    let link = document.querySelector<HTMLLinkElement>("link[data-intro-fonts]");
    if (!link) {
      link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = FONT_CSS;
      link.dataset.introFonts = "1";
      document.head.appendChild(link);
    }
    const done = () => {
      const sample = "InPlay 每一幕都由你决定 柜面大额转账 知识库 看板 培训报告 0123456789%";
      Promise.all([
        document.fonts.load(`600 40px Inter`, sample),
        document.fonts.load(`500 40px 'Noto Sans SC'`, sample),
        document.fonts.load(`700 40px 'Noto Serif SC'`, sample),
        document.fonts.load(`italic 500 40px 'Cormorant Garamond'`, "Play"),
      ]).finally(() => document.fonts.ready.then(() => continueRender_(handle)));
    };
    if (link.sheet) done();
    else link.addEventListener("load", done, { once: true });
    const t = setTimeout(() => continueRender_(handle), 25000);
    return () => clearTimeout(t);
  }, [handle]);
  return null;
};

// ---------- 背景、窗口、侧栏 ----------
export const FrameBg: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <AbsoluteFill style={{ background: "radial-gradient(1200px 800px at 90% 0%, #c9d6ee 0%, rgba(201,214,238,0) 65%), radial-gradient(1000px 800px at 0% 100%, #dfe2ea 0%, rgba(223,226,234,0) 70%), #d3d8e1", fontFamily: SANS, color: C.ink }}>
    {children}
  </AbsoluteFill>
);

export const glass: React.CSSProperties = {
  background: "linear-gradient(180deg, rgba(255,255,255,0.78) 0%, rgba(255,255,255,0.56) 100%)",
  border: "1.5px solid rgba(255,255,255,0.9)",
  borderRadius: 28,
  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.7), 0 14px 40px rgba(40,55,90,0.1)",
};

/** 应用窗口：左侧栏 + 右侧内容，尺寸按 1920×1080 放大 1.3 倍的设计稿 */
export const AppWindow: React.FC<{ side?: React.ReactNode; children: React.ReactNode; sideW?: number; style?: React.CSSProperties }> = ({ side, children, sideW = 320, style }) => (
  <div style={{ position: "absolute", inset: 22, display: "flex", borderRadius: 36, overflow: "hidden", border: "1.5px solid rgba(255,255,255,0.85)",
    background: "radial-gradient(900px 640px at 100% 0%, rgba(196,214,246,0.85) 0%, rgba(196,214,246,0) 70%), radial-gradient(780px 640px at 0% 0%, rgba(255,255,255,0.9) 0%, rgba(255,255,255,0) 70%), linear-gradient(160deg,#f3f5f9 0%,#e7ecf4 60%,#e1e8f3 100%)",
    boxShadow: "0 40px 100px rgba(40,55,90,0.18)", ...style }}>
    {side && (
      <div style={{ width: sideW, flexShrink: 0, borderRight: "1.5px solid rgba(255,255,255,0.75)", background: "linear-gradient(180deg, rgba(255,255,255,0.5), rgba(255,255,255,0.18))", padding: "30px 18px 22px", display: "flex", flexDirection: "column", gap: 4 }}>
        {side}
      </div>
    )}
    <div style={{ flex: 1, minWidth: 0, position: "relative" }}>{children}</div>
  </div>
);

export const LogoMark: React.FC<{ size?: number }> = ({ size = 34 }) => (
  <svg width={size} height={size} viewBox="0 0 26 26"><rect width="26" height="26" rx="8" fill={C.navy} /><path d="M10.5 8.2 L18 13 L10.5 17.8 Z" fill="#fff" /></svg>
);
export const Brand: React.FC = () => (
  <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "4px 14px 22px", fontSize: 24, fontWeight: 600 }}><LogoMark />InPlay</div>
);
export const SideLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => <div style={{ fontSize: 15, color: C.ink3, padding: "16px 14px 8px" }}>{children}</div>;
export const NavItem: React.FC<{ on?: boolean; children: React.ReactNode; icon?: React.ReactNode }> = ({ on, children, icon }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 14, height: 54, padding: "0 16px", borderRadius: 18, fontSize: 18, color: on ? C.ink : C.ink2, fontWeight: on ? 600 : 400,
    background: on ? "#fff" : "transparent", boxShadow: on ? "0 2px 12px rgba(40,55,90,0.08)" : undefined }}>
    {icon}{children}
  </div>
);

/** 主侧栏（发现 / 创作 / 看板 / 知识库） */
export const MainSide: React.FC<{ active: "discover" | "create" | "board" | "kb" }> = ({ active }) => {
  const ic = (d: string) => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
  return (
    <>
      <Brand />
      <SideLabel>主菜单</SideLabel>
      <NavItem on={active === "discover"} icon={ic("M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15.5 8.5l-2 5-5 2 2-5z")}>发现</NavItem>
      <NavItem on={active === "create"} icon={ic("M12 20h8M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z")}>创作</NavItem>
      <NavItem on={active === "board"} icon={ic("M4 20V11M10 20V5M16 20v-6M21 20H3")}>看板</NavItem>
      <NavItem on={active === "kb"} icon={ic("M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2zM4 20a2 2 0 0 0 2 1h13")}>知识库</NavItem>
      <div style={{ marginTop: "auto", display: "flex", alignItems: "center", gap: 12, padding: 12, borderRadius: 20, background: "rgba(255,255,255,0.6)", border: "1.5px solid rgba(255,255,255,0.85)" }}>
        <span style={{ width: 42, height: 42, borderRadius: "50%", background: C.navy, color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 600 }}>G</span>
        <div><div style={{ fontSize: 16, fontWeight: 600 }}>Group 6</div><div style={{ fontSize: 14, color: C.ink3 }}>合规培训组</div></div>
      </div>
    </>
  );
};

// ---------- AI 元素 ----------
export const Fluid: React.FC<{ size: number; spin?: number }> = ({ size, spin = 0 }) => (
  <div style={{ width: size, height: size, borderRadius: "50%", flexShrink: 0, position: "relative",
    background: `radial-gradient(circle at 34% 28%, rgba(255,255,255,0.95) 0 7%, rgba(255,255,255,0) 28%), conic-gradient(from ${210 + spin}deg at 55% 55%, #f39fd0, #b8a4ff, #86c3fb, #c8efff, #f4b0db, #f39fd0)`,
    boxShadow: `inset -${size * 0.12}px -${size * 0.16}px ${size * 0.3}px rgba(100,110,255,0.35), inset ${size * 0.1}px ${size * 0.12}px ${size * 0.26}px rgba(255,255,255,0.75), 0 ${size * 0.18}px ${size * 0.4}px rgba(140,140,255,0.3)` }} />
);
export const AiRing: React.FC<{ children: React.ReactNode; style?: React.CSSProperties; inner?: React.CSSProperties }> = ({ children, style, inner }) => (
  <div style={{ background: AI, padding: 2, borderRadius: 30, boxShadow: "0 18px 50px rgba(140,130,240,0.22)", ...style }}>
    <div style={{ background: "rgba(255,255,255,0.96)", borderRadius: 28, ...inner }}>{children}</div>
  </div>
);

// ---------- 光标 ----------
/** 光标按关键帧移动：[帧, x, y]，在 clicks 里的帧按下 */
export const Cursor: React.FC<{ f: number; keys: [number, number, number][]; clicks?: number[]; appear?: number; hide?: number }> = ({ f, keys, clicks = [], appear = 0, hide = 1e9 }) => {
  let x = keys[0][1], y = keys[0][2];
  for (let i = 0; i < keys.length - 1; i++) {
    const [fa, xa, ya] = keys[i], [fb, xb, yb] = keys[i + 1];
    if (f >= fa && f <= fb) { const t = inOut(p(f, fa, fb)); x = lerp(xa, xb, t); y = lerp(ya, yb, t); }
    if (f > fb) { x = xb; y = yb; }
  }
  const press = clicks.some((c) => f >= c && f < c + 5);
  const ripple = clicks.map((c) => f - c).find((d) => d >= 0 && d < 14);
  const op = Math.min(p(f, appear, appear + 6), 1 - p(f, hide, hide + 6));
  return (
    <div style={{ position: "absolute", left: x, top: y, zIndex: 50, opacity: op, pointerEvents: "none" }}>
      {ripple !== undefined && <div style={{ position: "absolute", left: -22 + 4, top: -22 + 4, width: 44, height: 44, borderRadius: "50%", border: "2px solid rgba(91,132,245,0.7)", transform: `scale(${0.4 + ripple / 10})`, opacity: 1 - ripple / 14 }} />}
      <svg width="34" height="34" viewBox="0 0 30 30" style={{ transform: `scale(${press ? 0.88 : 1})`, filter: "drop-shadow(0 4px 8px rgba(0,0,0,0.25))" }}>
        <path d="M3 2 L3 25 L10 19 L15 29 L20 27 L15 17 L25 16 Z" fill="#fff" stroke={C.navy} strokeWidth="1.6" />
      </svg>
    </div>
  );
};
/** 被光标按下时的按钮缩放 */
export const pressScale = (f: number, at: number) => (f >= at && f < at + 4 ? 0.96 : f >= at + 4 && f < at + 8 ? 1.02 : 1);

// ---------- 模块标题、示例数据角标 ----------
export const ModuleTag: React.FC<{ f: number; en: string; zh: string; at?: number; out?: number; dark?: boolean }> = ({ f, en, zh, at = 4, out = 60, dark }) => {
  const t = ease(p(f, at, at + 10)) * (1 - p(f, out, out + 10));
  return (
    <div style={{ position: "absolute", left: 70, top: 56, zIndex: 40, opacity: t, transform: `translateY(${(1 - t) * -12}px)`, display: "flex", alignItems: "center", gap: 14,
      padding: "12px 22px 12px 14px", borderRadius: 999, background: dark ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.88)", border: dark ? "1px solid rgba(255,255,255,0.2)" : "1.5px solid #fff",
      boxShadow: "0 10px 30px rgba(40,55,90,0.12)", backdropFilter: "blur(12px)", color: dark ? "#fff" : C.ink }}>
      <span style={{ width: 10, height: 10, borderRadius: "50%", background: AI }} />
      <span style={{ fontSize: 16, letterSpacing: "0.16em", fontWeight: 600, opacity: 0.7 }}>{en}</span>
      <span style={{ fontSize: 20, fontWeight: 600 }}>{zh}</span>
    </div>
  );
};
export const SampleNote: React.FC<{ dark?: boolean }> = ({ dark }) => (
  <div style={{ position: "absolute", right: 46, bottom: 30, fontSize: 15, letterSpacing: "0.04em", color: dark ? "rgba(255,255,255,0.45)" : "rgba(80,90,110,0.55)", zIndex: 45, fontFamily: SANS }}>Sample data</div>
);

// ---------- 字幕：按配音的词时间切成短句 ----------
export function phrases(n: number) {
  const s = shotT(n);
  const lead = s.vo.from - s.from;
  const out: { text: string; from: number; to: number }[] = [];
  let cur: Word[] = [];
  // 原句里的词（带标点）；单独的破折号并到前一个词后面，这样和边界里的词一一对应
  const raw: string[] = [];
  for (const tok of s.text.split(/\s+/)) {
    if (tok === "—" && raw.length) raw[raw.length - 1] += " —";
    else raw.push(tok);
  }
  s.words.forEach((w, i) => {
    cur.push({ ...w, w: raw[i] ?? w.w });
    const word = raw[i] ?? w.w;
    const brk = /[.?!]$/.test(word) || (/[,—]$/.test(word) && cur.length >= 3) || cur.length >= 9;
    if (brk || i === s.words.length - 1) {
      out.push({ text: cur.map((x) => x.w).join(" "), from: lead + cur[0].at, to: lead + cur[cur.length - 1].end });
      cur = [];
    }
  });
  // 每句至少显示到下一句开始，最后一句多停 0.4 秒
  return out.map((ph, i) => ({ ...ph, to: i < out.length - 1 ? out[i + 1].from : ph.to + 12 }));
}
export const Subtitles: React.FC<{ n: number; f: number; dark?: boolean }> = ({ n, f }) => {
  const ph = phrases(n).find((x) => f >= x.from - 2 && f < x.to);
  if (!ph) return null;
  const t = p(f, ph.from - 2, ph.from + 4);
  return (
    <div style={{ position: "absolute", left: 0, right: 0, bottom: 64, display: "flex", justifyContent: "center", zIndex: 60, opacity: t }}>
      <div style={{ maxWidth: 1320, padding: "12px 28px", borderRadius: 18, background: "rgba(13,17,27,0.62)", backdropFilter: "blur(10px)", color: "#fff", fontFamily: SANS,
        fontSize: 40, fontWeight: 500, lineHeight: 1.3, textAlign: "center", letterSpacing: "-0.005em", boxShadow: "0 10px 30px rgba(0,0,0,0.2)" }}>
        {ph.text.replace(/\s—$/, " —")}
      </div>
    </div>
  );
};

/** 图片（object-fit cover）+ 可选的缓慢推镜 */
export const Photo: React.FC<{ src: string; style?: React.CSSProperties; zoom?: number; pos?: string }> = ({ src, style, zoom = 1, pos = "center" }) => (
  <div style={{ overflow: "hidden", position: "relative", ...style }}>
    <Img src={src} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: pos, transform: `scale(${zoom})` }} />
  </div>
);
