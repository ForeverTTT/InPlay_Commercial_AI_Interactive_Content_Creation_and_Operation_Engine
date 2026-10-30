"use client";
// 游玩的各个画面（界面设计第 7 节）：标题画面、场景（对白 + 选项）、结局画面、菜单、试玩小地图
import clsx from "clsx";
import { Map as MapIcon, Menu as MenuIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArtPlaceholder } from "@/components/ui/Decor";
import { ENDING_LABEL } from "@/lib/format";
import { layout, NODE_H, NODE_W } from "@/lib/graph/layout";
import type { PChar, PEdge, PlayableGraph, PNode, Segment } from "@/lib/player/engine";

export const AI_NOTE = "本故事由 AI 辅助生成";
const TRACK_NOTE = "我们会匿名记录你的选择，用于帮助作者改进故事。";

/** 场景图全屏，缓慢推镜（每次换场景重新开始）；没有图时用画风色块 */
export function Backdrop({ url, seed, palette, dim = 0, slow = false }: { url: string | null; seed: string; palette?: string[]; dim?: number; slow?: boolean }) {
  // 记录"哪张图已经加载好"：缓存的图片 onLoad 可能比 effect 更早触发
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const loaded = !!url && loadedUrl === url;
  const setLoaded = () => setLoadedUrl(url);
  return (
    <div className="absolute inset-0 overflow-hidden bg-bg0">
      <ArtPlaceholder palette={palette} seed={seed} className="absolute inset-0" shimmer={!!url && !loaded} />
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={url} src={url} alt="" onLoad={setLoaded} ref={(el) => { if (el?.complete && el.naturalWidth && loadedUrl !== url) setLoadedUrl(url); }}
          className="kenburns absolute inset-0 h-full w-full object-cover transition-opacity duration-slow"
          style={{ opacity: loaded ? 1 : 0, animationDuration: slow ? "20s" : undefined }} />
      )}
      <div className="absolute inset-0 vignette" />
      {dim > 0 && <div className="absolute inset-0 transition-opacity duration-slow" style={{ background: "var(--black)", opacity: dim }} />}
    </div>
  );
}

export function TitleScreen({ g, cover, minutes, preview, onStart }: { g: PlayableGraph; cover: string | null; minutes: number | null; preview: boolean; onStart: () => void }) {
  const endings = g.nodes.filter((n) => n.is_ending).length;
  return (
    <div className="absolute inset-0 fade-in">
      <Backdrop url={cover} seed={g.story.title} palette={g.story.palette} dim={0.15} slow />
      <div className="absolute inset-x-0 bottom-0 h-3/4 fade-bottom" />
      {/* 文字区域再压一层径向暗部，简介在复杂画面上也清楚 */}
      <div className="absolute inset-x-0 bottom-0 h-1/2" style={{ background: "radial-gradient(ellipse at 50% 70%, var(--scrim) 0%, transparent 70%)" }} />
      <div className="absolute inset-x-0 bottom-[14vh] flex flex-col items-center px-10 text-center">
        <span className="tag mb-5">INPLAY</span>
        <h1 className="font-serif text-3xl text-t1 rise">{g.story.title}</h1>
        {g.story.logline && <p className="mt-5 max-w-[640px] text-lg text-t2 rise" style={{ animationDelay: "80ms" }}>{g.story.logline}</p>}
        <p className="num mt-4 text-sm text-t3 rise" style={{ animationDelay: "160ms" }}>约 {minutes ?? 5} 分钟 · {endings} 个结局</p>
        <button onClick={onStart} autoFocus
          className="mt-10 h-12 border border-gold px-12 font-serif text-lg text-gold transition-colors duration-fast hover:bg-[rgba(200,164,100,0.06)] hover:text-goldhi rise"
          style={{ animationDelay: "240ms" }}>
          开始
        </button>
      </div>
      <p className="absolute inset-x-0 bottom-6 text-center text-xs text-t3">{preview ? AI_NOTE : `${AI_NOTE} · ${TRACK_NOTE}`}</p>
    </div>
  );
}

/** 逐字显示；skip 时直接显示完整句子 */
export function TypeLine({ text, skip, onDone, className }: { text: string; skip: boolean; onDone: () => void; className?: string }) {
  const [n, setN] = useState(0);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    setN(0);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setN(text.length); return; }
    const t = setInterval(() => setN((x) => (x >= text.length ? x : x + 1)), 38);
    return () => clearInterval(t);
  }, [text]);
  useEffect(() => { if (skip) setN(text.length); }, [skip, text.length]);
  useEffect(() => { if (n >= text.length) done.current(); }, [n, text.length]);
  return <span className={clsx(className, n < text.length && "caret")}>{text.slice(0, n)}</span>;
}

export function Dialogue({ seg, chars, typing, onTyped }: { seg: Segment; chars: PChar[]; typing: boolean; onTyped: () => void }) {
  const c = seg.speaker ? chars.find((x) => x.id === seg.speaker) : undefined;
  return (
    <div className="flex max-w-[860px] items-start gap-5 fade-in" key={seg.text}>
      {c && (
        <span className="mt-1 h-[72px] w-[56px] shrink-0 overflow-hidden border border-line bg-bg2">
          {c.avatar_url
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={c.avatar_url} alt={c.name} className="h-full w-full object-cover" />
            : <ArtPlaceholder seed={c.name} className="h-full w-full" shimmer={false} />}
        </span>
      )}
      <div className="min-w-0">
        {c && <p className="mb-2 font-sans text-xs uppercase tracking-label text-gold">{c.name}</p>}
        <p className={clsx("text-lg leading-[1.8]", seg.narration || !c ? "italic text-t2" : "text-t1")}>
          {c ? "“" : ""}<TypeLine text={seg.text} skip={!typing} onDone={onTyped} />{c ? "”" : ""}
        </p>
      </div>
    </div>
  );
}

export function ChoiceList({ choices, chosen, onChoose }: { choices: PEdge[]; chosen: string | null; onChoose: (id: string) => void }) {
  return (
    <ol className="flex flex-col items-end gap-3">
      {choices.map((e, i) => (
        <li key={e.id} className="rise" style={{ animationDelay: `${i * 80}ms` }}>
          <button onClick={() => !chosen && onChoose(e.id)} disabled={!!chosen}
            className={clsx("group relative flex items-baseline gap-4 py-1.5 pl-6 pr-2 text-right text-lg transition-all duration-mid ease-cine",
              chosen === e.id ? "text-gold" : chosen ? "opacity-0" : "text-t1 hover:translate-x-1 hover:text-goldhi")}>
            <span className={clsx("absolute left-0 top-1/2 h-3 w-3 -translate-y-1/2 border-l border-t border-gold transition-opacity duration-fast",
              chosen === e.id ? "opacity-100" : "opacity-0 group-hover:opacity-100")} />
            <span className="num text-sm text-gold">{i + 1}</span>
            <span>{e.label}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

const ENDING_TONE: Record<string, string> = { good: "text-moss border-moss", neutral: "text-t2 border-t3", bad: "text-ember border-ember" };

export function EndingScreen({ node, palette, isAuthor, preview, onReplay, onLobby, onData, onEdit }:
  { node: PNode; palette?: string[]; isAuthor: boolean; preview: boolean; onReplay: () => void; onLobby: () => void; onData: () => void; onEdit: () => void }) {
  const t = node.ending_type ?? "neutral";
  return (
    <div className="absolute inset-0 fade-in" style={{ animationDuration: "1200ms" }}>
      <Backdrop url={node.image_url} seed={node.id} palette={palette} dim={0.4} slow />
      <div className="absolute inset-x-0 bottom-0 h-full fade-bottom" />
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="tag mb-4 rise">结局</span>
        <h2 className="font-serif text-[56px] leading-tight text-t1 rise" style={{ animationDelay: "200ms" }}>{node.title}</h2>
        <span className={clsx("mt-5 border px-2 text-xs tracking-label rise", ENDING_TONE[t])} style={{ animationDelay: "320ms" }}>
          {ENDING_LABEL[t]}结局
        </span>
        <div className="mt-14 flex items-center gap-8 rise" style={{ animationDelay: "480ms" }}>
          <button onClick={onReplay} className="h-11 border border-gold px-8 font-serif text-base text-gold hover:bg-[rgba(200,164,100,0.06)] hover:text-goldhi">再玩一次</button>
          {preview
            ? <button onClick={onEdit} className="text-sm text-t2 hover:text-gold">回到编辑</button>
            : <button onClick={onLobby} className="text-sm text-t2 hover:text-gold">返回大厅</button>}
          {isAuthor && !preview && <button onClick={onData} className="text-sm text-t2 hover:text-gold">查看数据</button>}
        </div>
      </div>
      <p className="absolute inset-x-0 bottom-6 text-center text-xs text-t3">{AI_NOTE}</p>
    </div>
  );
}

export function PlayMenu({ open, preview, onResume, onRestart, onLobby, onEdit }:
  { open: boolean; preview: boolean; onResume: () => void; onRestart: () => void; onLobby: () => void; onEdit: () => void }) {
  if (!open) return null;
  const item = "font-serif text-xl text-t2 transition-colors duration-fast hover:text-gold";
  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-7 bg-[rgba(5,6,7,0.72)] backdrop-blur-[4px] fade-in" style={{ animationDuration: "240ms" }}
      role="dialog" aria-label="菜单">
      <span className="tag mb-2">菜单</span>
      <button className={item} onClick={onResume} autoFocus>继续</button>
      <button className={item} onClick={onRestart}>重新开始</button>
      {preview && <button className={item} onClick={onEdit}>回到编辑</button>}
      <button className={item} onClick={onLobby}>返回大厅</button>
    </div>
  );
}

export function TopIcons({ preview, onMenu, onMap }: { preview: boolean; onMenu: () => void; onMap: () => void }) {
  return (
    <>
      <button aria-label="菜单（Esc）" title="菜单（Esc）" onClick={onMenu} className="absolute left-6 top-6 z-20 text-t2 transition-colors hover:text-t1">
        <MenuIcon size={22} strokeWidth={1.5} />
      </button>
      {preview && (
        <div className="absolute right-6 top-6 z-20 flex items-center gap-4">
          <span className="border border-gold px-2 text-xs tracking-label text-gold">试玩</span>
          <button aria-label="地图（M）" title="地图（M）" onClick={onMap} className="text-t2 transition-colors hover:text-t1"><MapIcon size={20} strokeWidth={1.5} /></button>
        </div>
      )}
    </>
  );
}

/** 试玩：按 M 打开小地图，显示整张故事地图和当前位置；点节点可以跳过去 */
export function PreviewMiniMap({ g, current, path, onJump, onClose }: { g: PlayableGraph; current: string; path: string[]; onJump: (id: string) => void; onClose: () => void }) {
  const pos = useMemo(() => layout(g.nodes.map((n) => ({ id: n.id })), g.edges.map((e) => ({ from_node: e.from, to_node: e.to }))), [g]);
  const xs = Object.values(pos).map((p) => p.x);
  const ys = Object.values(pos).map((p) => p.y);
  const minX = Math.min(...xs) - 40, minY = Math.min(...ys) - 40;
  const w = Math.max(...xs) + NODE_W + 40 - minX, h = Math.max(...ys) + NODE_H + 40 - minY;
  const visited = new Set(path);
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(5,6,7,0.72)] backdrop-blur-[4px] fade-in" onClick={onClose}>
      <div className="max-h-[80vh] w-[min(1100px,90vw)] border border-line bg-bg1 p-6" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <span className="tag">故事地图 · 当前位置</span>
          <span className="text-xs text-t3">点击节点从那里继续试玩 · M 关闭</span>
        </div>
        <svg viewBox={`${minX} ${minY} ${w} ${h}`} className="max-h-[66vh] w-full">
          {g.edges.map((e) => {
            const a = pos[e.from], b = pos[e.to];
            if (!a || !b) return null;
            const x1 = a.x + NODE_W, y1 = a.y + NODE_H / 2, x2 = b.x, y2 = b.y + NODE_H / 2;
            const d = `M${x1},${y1} C${x1 + 60},${y1} ${x2 - 60},${y2} ${x2},${y2}`;
            const walked = visited.has(e.from) && visited.has(e.to);
            return <path key={e.id} d={d} fill="none" style={{ stroke: walked ? "var(--gold)" : "var(--teal)", strokeOpacity: walked ? 0.9 : 0.35, strokeWidth: walked ? 3 : 2 }} />;
          })}
          {g.nodes.map((n) => {
            const p = pos[n.id];
            const cur = n.id === current;
            return (
              <g key={n.id} onClick={() => onJump(n.id)} style={{ cursor: "pointer" }}>
                <rect x={p.x} y={p.y} width={NODE_W} height={NODE_H} rx={2}
                  style={{ fill: "var(--bg-2)", stroke: cur ? "var(--gold)" : visited.has(n.id) ? "var(--teal)" : "var(--line)", strokeWidth: cur ? 4 : 2,
                    filter: cur ? "drop-shadow(0 0 12px var(--gold))" : undefined }} />
                <text x={p.x + 16} y={p.y + NODE_H / 2 + 8} style={{ fill: cur ? "var(--gold)" : "var(--text-1)", fontSize: 22, fontFamily: "'Noto Serif SC', serif" }}>
                  {n.title.slice(0, 8)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
