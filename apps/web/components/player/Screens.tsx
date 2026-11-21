"use client";
// 游玩的各个画面（界面设计第 7 节）：标题画面、场景（对白 + 选项）、结局画面、菜单、试玩小地图
import clsx from "clsx";
import { LogOut, Map as MapIcon, Pause } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { FitTitle } from "@/components/ui/Brand";
import { ArtPlaceholder } from "@/components/ui/Decor";
import { roman } from "@/lib/format";
import { layout, NODE_H, NODE_W } from "@/lib/graph/layout";
import type { PChar, PEdge, PlayableGraph, PNode, RecapItem, Segment } from "@/lib/player/engine";
import type { SnapshotKnowledge } from "@/lib/types";
import { GameoverCard, QuoteNote, RecapList } from "./Knowledge";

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

export function TitleScreen({ g, cover, minutes, preview, onStart, resume, onExit }:
  { g: PlayableGraph; cover: string | null; minutes: number | null; preview: boolean; onStart: () => void;
    resume?: { title: string; scenes: number; onResume: () => void } | null; onExit?: () => void }) {
  const endings = g.nodes.filter((n) => n.is_ending).length;
  return (
    <div className="absolute inset-0 fade-in">
      <Backdrop url={cover} seed={g.story.title} palette={g.story.palette} dim={0.15} slow />
      <div className="absolute inset-x-0 bottom-0 h-3/4 fade-bottom" />
      {/* 文字区域再压一层径向暗部，简介在复杂画面上也清楚 */}
      <div className="absolute inset-x-0 bottom-0 h-1/2" style={{ background: "radial-gradient(ellipse at 50% 70%, var(--scrim) 0%, transparent 70%)" }} />
      <div className="absolute inset-x-0 bottom-[14vh] flex flex-col items-center px-10 text-center">
        <span className="kicker mb-5">NOW PLAYING</span>
        <h1 className="m-0 font-serif text-3xl text-t1 rise" style={{ fontWeight: 900, letterSpacing: "0.06em" }}>{g.story.title}</h1>
        {g.story.logline && <p className="mt-5 max-w-[640px] text-lg text-t2 rise" style={{ animationDelay: "80ms" }}>{g.story.logline}</p>}
        <p className="num mt-4 text-sm text-t3 rise" style={{ animationDelay: "160ms" }}>约 {minutes ?? 5} 分钟 · {endings} 个结局</p>
        {resume ? (
          <div className="mt-10 flex flex-col items-center gap-4 rise" style={{ animationDelay: "240ms" }}>
            <div className="flex gap-3.5">
              <button onClick={resume.onResume} autoFocus className="btn-gold h-[54px] px-10 text-lg">继续游玩</button>
              <button onClick={onStart} className="btn-glass h-[54px] px-8 text-[15px]">从头开始</button>
            </div>
            <span className="font-mono text-[11px] text-t3" style={{ letterSpacing: "0.12em" }}>
              上次停在「{resume.title}」· 已经过 {resume.scenes} 个场景
            </span>
          </div>
        ) : (
          <button onClick={onStart} autoFocus
            className="btn-gold mt-10 h-[54px] px-12 text-lg rise"
            style={{ animationDelay: "240ms" }}>
            开始
          </button>
        )}
      </div>
      {onExit && (
        <button type="button" onClick={onExit} className="btn-glass absolute right-6 top-6 z-20 h-9 gap-2 px-3.5 text-[13px]">
          <LogOut size={14} strokeWidth={1.5} />退出试玩
        </button>
      )}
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
        {c && <p className="mb-2 font-serif text-xs tracking-label text-goldtext" style={{ fontWeight: 700 }}>{c.name}</p>}
        <p className={clsx("text-lg leading-[1.8]", seg.narration || !c ? "italic text-t2" : "text-t1")}>
          {c ? "“" : ""}<TypeLine text={seg.text} skip={!typing} onDone={onTyped} />{c ? "”" : ""}
        </p>
      </div>
    </div>
  );
}

export function ChoiceList({ choices, chosen, onChoose, knowledge }: { choices: PEdge[]; chosen: string | null; onChoose: (id: string) => void; knowledge?: SnapshotKnowledge | null }) {
  return (
    <ol className="flex flex-col items-end gap-3">
      {choices.map((e, i) => (
        <li key={e.id} className="rise" style={{ animationDelay: `${i * 80}ms` }}>
          <button onClick={() => !chosen && onChoose(e.id)} disabled={!!chosen}
            className={clsx("group relative flex items-baseline gap-4 py-1.5 pl-6 pr-2 text-right text-lg transition-all duration-mid ease-cine",
              chosen === e.id ? "text-goldtext" : chosen ? "opacity-0" : "text-t1 hover:translate-x-1 hover:text-goldhi")}>
            <span className={clsx("absolute left-0 top-1/2 h-3 w-3 -translate-y-1/2 border-l border-t border-gold transition-opacity duration-fast",
              chosen === e.id ? "opacity-100" : "opacity-0 group-hover:opacity-100")} />
            <span className="num text-sm text-goldtext">{i + 1}</span>
            <span>{e.label}{e.quote_source && <QuoteNote k={knowledge} cite={e.quote_source} />}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

const ENDING_TONE: Record<string, { label: string; txt: string; c: string }> = {
  good: { label: "GOOD ENDING · 好结局", txt: "text-good", c: "var(--moss)" },
  neutral: { label: "OPEN ENDING · 中性结局", txt: "text-t2", c: "var(--text-3)" },
  bad: { label: "BAD ENDING · 坏结局", txt: "text-bad", c: "var(--ember)" },
  gameover: { label: "GAME OVER · 出局", txt: "text-bad", c: "var(--ember)" },
};
const ENDING_EN: Record<string, string> = { good: "GOOD", neutral: "OPEN", bad: "BAD" };

export interface EndingInfo {
  index: number;              // 这个结局是第几个（1 起）
  total: number;
  route: { id: string; title: string }[];
  branch: { id: string; title: string } | null;   // 最后一个分岔点
  gallery: { id: string; title: string; type: string; image: string | null; unlocked: boolean; hint: string | null }[];
  elapsedMs: number;
  /** 走到这个结局的玩家占已完成局的比例；样本太少或拿不到时为 null */
  share: number | null;
  /** 知识库模式：快照里的知识、本局复盘、出局时违反的规定 */
  knowledge?: SnapshotKnowledge | null;
  recap?: RecapItem[];
  rule?: string | null;
}

/** 结局画面（界面设计 7.3）：宽银幕遮幅、THE END、单行结局名、你的路线、结局图鉴、回到上一个分岔点 */
export function EndingScreen({ node, palette, isAuthor, preview, info, untracked, onRewind, onReplay, onShare, onLobby, onData, onEdit }:
  { node: PNode; palette?: string[]; isAuthor: boolean; preview: boolean; info: EndingInfo; untracked: boolean;
    onRewind: () => void; onReplay: () => void; onShare: () => void; onLobby: () => void; onData: () => void; onEdit: () => void }) {
  const t = node.is_gameover ? ENDING_TONE.gameover : ENDING_TONE[node.ending_type ?? "neutral"] ?? ENDING_TONE.neutral;
  const mins = Math.floor(info.elapsedMs / 60000), secs = Math.floor((info.elapsedMs % 60000) / 1000);
  const time = `${mins}:${String(secs).padStart(2, "0")}`;
  return (
    <div className="absolute inset-0 fade-in" style={{ animationDuration: "1200ms" }}>
      <Backdrop url={node.image_url} seed={node.id} palette={palette} slow />
      <div className="absolute inset-0" style={{ background: "linear-gradient(to bottom, rgba(var(--scrim-rgb),0.55) 0%, rgba(var(--scrim-rgb),0.3) 28%, rgba(var(--scrim-rgb),0.9) 60%, rgb(var(--scrim-rgb)) 100%)" }} />
      <div className="absolute inset-0" style={{ background: "radial-gradient(ellipse at 50% 38%, transparent 35%, rgba(var(--scrim-rgb),0.75) 100%)" }} />
      <div aria-hidden className="absolute inset-x-0 top-0 h-14 bg-black" />
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-14 bg-black" />
      <span className="slate absolute left-10 top-5 z-10">FIN · {time}</span>
      <span className="slate absolute right-10 top-5 z-10">2.39 : 1</span>

      <div className="relative mx-auto flex h-full max-w-[1200px] flex-col items-center overflow-y-auto px-12 pb-[76px] pt-[104px]">
        <span className="font-display text-xs text-goldtext rise" style={{ fontWeight: 600, letterSpacing: "0.5em" }}>THE END · {roman(info.index)} / {roman(info.total)}</span>
        <div className="mt-[18px] w-full max-w-[900px] text-center rise" style={{ animationDelay: "160ms" }}>
          <FitTitle as="h2" text={node.title} max={80} min={44} className="text-center" style={{ letterSpacing: "0.1em" }} />
        </div>
        <div aria-hidden className="flare mt-3.5 w-[640px] max-w-full rise" style={{ animationDelay: "240ms" }} />
        <span className={clsx("mt-[18px] px-2.5 py-0.5 font-mono text-[10px] rise", t.txt)} style={{ letterSpacing: "0.24em", boxShadow: `0 0 0 1px ${t.c}`, animationDelay: "320ms" }}>{t.label}</span>
        <p className="mt-4 text-[15px] text-t2 rise" style={{ animationDelay: "380ms" }}>
          {info.share !== null && <>你和 <span className="font-display text-t1" style={{ fontWeight: 700 }}>{Math.round(info.share * 100)}%</span> 的玩家走到了这里 · </>}
          用时 <span className="font-display text-t1" style={{ fontWeight: 700 }}>{time}</span>
          {info.share === null && <> · 经过 <span className="font-display text-t1" style={{ fontWeight: 700 }}>{info.route.length}</span> 个场景</>}
          {untracked && <span className="ml-3 font-mono text-[11px] text-t3">这一局没有记录</span>}
        </p>

        {node.is_gameover && <GameoverCard reason={node.ending_reason} cite={node.ending_citation} rule={info.rule ?? null} k={info.knowledge} />}
        <RecapList items={info.recap ?? []} k={info.knowledge} />

        <section aria-label="你的路线" className="mt-12 w-full rise" style={{ animationDelay: "480ms" }}>
          <h3 className="m-0 mb-[18px] text-center font-display text-[11px] text-t3" style={{ fontWeight: 600, letterSpacing: "0.45em" }}>YOUR CUT · 你的路线</h3>
          <ol className="relative m-0 grid list-none p-0" style={{ gridTemplateColumns: `repeat(${info.route.length}, minmax(0, 1fr))` }}>
            <li aria-hidden className="absolute top-1.5 h-px bg-gold" style={{ left: `${50 / info.route.length}%`, right: `${50 / info.route.length}%`, boxShadow: "0 0 8px var(--gold)" }} />
            {info.route.map((r, i) => {
              const last = i === info.route.length - 1;
              const br = info.branch?.id === r.id && !last;
              return (
                <li key={`${r.id}-${i}`} className={clsx("relative flex flex-col items-center gap-3 px-1 text-center text-xs", last ? "text-good" : br ? "text-goldtext" : "text-t2")} style={{ fontWeight: 400 }}>
                  <span className="h-[13px] w-[13px]" style={last ? { background: "var(--moss)", boxShadow: "0 0 14px var(--moss)" }
                    : br ? { background: "var(--gold)", boxShadow: "0 0 14px var(--gold)" } : { background: "var(--bg-0)", boxShadow: "0 0 0 1px var(--gold)" }} />
                  <span className="line-clamp-2">{r.title}</span>
                  {br && <button type="button" onClick={onRewind} className="font-mono text-[10px] text-t3 hover:text-goldtext" style={{ letterSpacing: "0.1em" }}>从这里重选</button>}
                </li>
              );
            })}
          </ol>
        </section>

        <section aria-label="结局图鉴" className="mt-11 flex flex-wrap justify-center gap-5 rise" style={{ animationDelay: "600ms" }}>
          {info.gallery.map((e, i) => e.unlocked ? (
            <div key={e.id} className="relative h-[126px] w-[224px] overflow-hidden"
              style={{ boxShadow: `0 0 0 1px ${e.id === node.id ? "var(--gold)" : "var(--line-2)"}, 0 20px 50px var(--shadow)` }}>
              {e.image
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={e.image} alt="" className="photo h-full w-full object-cover" />
                : <ArtPlaceholder seed={e.id} palette={palette} className="h-full w-full" shimmer={false} />}
              <span className="absolute inset-0" style={{ background: "linear-gradient(to bottom, rgba(var(--scrim-rgb),0) 30%, rgba(var(--scrim-rgb),0.92) 100%)" }} />
              <span className="absolute bottom-3 left-3.5 flex flex-col gap-0.5 text-left">
                <span className={clsx("font-mono text-[9px]", ENDING_TONE[e.type]?.txt)} style={{ letterSpacing: "0.22em" }}>{roman(i + 1)} · UNLOCKED</span>
                <span className="font-serif text-[15px] text-t1" style={{ fontWeight: 700 }}>{e.title}</span>
              </span>
            </div>
          ) : (
            <div key={e.id} className="glass relative flex h-[126px] w-[224px] flex-col justify-end gap-0.5 px-3.5 py-3 text-left">
              <span aria-hidden className="absolute left-3.5 top-2.5 font-display text-[30px] text-t4" style={{ fontWeight: 700 }}>{roman(i + 1)}</span>
              <span className="font-mono text-[9px] text-t3" style={{ letterSpacing: "0.22em" }}>{ENDING_EN[e.type] ?? "OPEN"} · LOCKED</span>
              <span className="text-xs text-t3">{e.hint ?? "还有一条路通向这里"}</span>
            </div>
          ))}
        </section>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-3.5 rise" style={{ animationDelay: "720ms" }}>
          {info.branch && <button type="button" onClick={onRewind} className="btn-gold h-[52px] px-[30px]"><span className="text-base">回到上一个分岔点</span></button>}
          <button type="button" onClick={onReplay} className={clsx(info.branch ? "btn-glass" : "btn-gold", "h-[52px] px-[22px] text-sm")}>{info.branch ? "从头再玩" : <span className="text-base">再玩一次</span>}</button>
          {!preview && <button type="button" onClick={onShare} className="btn-glass h-[52px] px-[22px] text-sm">分享这个结局</button>}
          {preview
            ? <button type="button" onClick={onEdit} className="btn-glass h-[52px] px-[22px] text-sm">回到编辑</button>
            : <button type="button" onClick={onLobby} className="btn-glass h-[52px] px-[22px] text-sm">返回大厅</button>}
          {isAuthor && !preview && <button type="button" onClick={onData} className="btn-glass h-[52px] px-[22px] text-sm">查看数据</button>}
        </div>
      </div>
      <p className="absolute inset-x-0 bottom-5 z-10 m-0 text-center font-mono text-[10px] text-t3" style={{ letterSpacing: "0.16em" }}>{AI_NOTE}</p>
    </div>
  );
}

/** 换幕：黑场中间一行幕名，停 1.2 秒（界面设计 7.2） */
export function ActCard({ label }: { label: { en: string; zh: string } | null }) {
  if (!label) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-[76] flex flex-col items-center justify-center gap-3 fade-in" style={{ animationDuration: "400ms" }}>
      <span className="font-display text-sm text-goldtext" style={{ fontWeight: 700, letterSpacing: "0.5em" }}>{label.en}</span>
      <span className="font-serif text-[32px] text-t1" style={{ fontWeight: 900, letterSpacing: "0.3em" }}>{label.zh}</span>
    </div>
  );
}

/** 回看（L）：本局读过的场景和对白 */
export function Backlog({ entries, onClose }: { entries: { title: string; segs: (Segment & { speakerName?: string })[] }[]; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[70] flex justify-end bg-[rgba(var(--scrim-rgb),0.55)] fade-in" style={{ animationDuration: "200ms" }} onClick={onClose} role="dialog" aria-label="回看">
      <div className="glass flex h-full w-[520px] flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-line px-7 py-5">
          <span className="kicker">BACKLOG · 回看</span>
          <span className="font-mono text-[10px] text-t3" style={{ letterSpacing: "0.14em" }}>L / ESC 关闭</span>
        </div>
        <div className="flex-1 overflow-y-auto px-7 py-6">
          {entries.map((e, i) => (
            <section key={i} className="mb-7">
              <h4 className="m-0 mb-3 font-mono text-[10px] text-goldtext" style={{ letterSpacing: "0.16em" }}>SC.{String(i + 1).padStart(2, "0")} · {e.title}</h4>
              {e.segs.map((sg, k) => (
                <p key={k} className={clsx("m-0 mb-2.5 text-[15px] leading-[1.8]", sg.narration || !sg.speaker ? "italic text-t2" : "text-t1")}>
                  {sg.speakerName && <span className="mr-2 font-serif text-xs not-italic text-goldtext" style={{ fontWeight: 700 }}>{sg.speakerName}</span>}
                  {sg.text}
                </p>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

/** 暂停菜单（Esc 或左上角暂停键）：正式游玩可以"保存并退出"，下次打开接着玩；试玩可以直接回到编辑 */
export function PlayMenu({ open, preview, ending = false, onResume, onRestart, onSaveExit, onLobby, onEdit }:
  { open: boolean; preview: boolean; ending?: boolean; onResume: () => void; onRestart: () => void; onSaveExit: () => void;
    onLobby: () => void; onEdit: () => void }) {
  if (!open) return null;
  const item = "font-serif text-xl text-t2 transition-colors duration-fast hover:text-goldtext";
  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-7 bg-[rgba(var(--scrim-rgb),0.72)] backdrop-blur-[6px] fade-in" style={{ animationDuration: "240ms" }}
      role="dialog" aria-label="已暂停" onClick={(e) => e.stopPropagation()}>
      <span className="kicker">PAUSED</span>
      <span className="-mt-4 mb-2 font-serif text-2xl text-t1" style={{ fontWeight: 900, letterSpacing: "0.1em" }}>已暂停</span>
      <button className={item} onClick={onResume} autoFocus>继续</button>
      {preview
        ? <button className={item} onClick={onEdit}>退出试玩，回到编辑</button>
        : !ending && <button className={item} onClick={onSaveExit}>保存进度并退出</button>}
      <button className={item} onClick={onRestart}>重新开始</button>
      {!preview && <button className={clsx(item, "!text-base text-t3")} onClick={onLobby}>不保存，返回大厅</button>}
      {!preview && !ending && <span className="mt-2 font-mono text-[11px] text-t3" style={{ letterSpacing: "0.12em" }}>进度保存在这台设备上，下次打开这个故事可以接着玩</span>}
    </div>
  );
}

export function TopIcons({ preview, menu = true, hints = true, auto = false, onMenu, onMap, onExit }:
  { preview: boolean; menu?: boolean; hints?: boolean; auto?: boolean; onMenu: () => void; onMap: () => void; onExit?: () => void }) {
  return (
    <>
      {menu && (
        <button type="button" aria-label="暂停（Esc）" title="暂停（Esc）" onClick={onMenu}
          className="btn-glass absolute left-6 top-5 z-20 h-9 gap-2 px-3.5 text-[13px] text-t2">
          <Pause size={14} strokeWidth={1.75} />暂停
        </button>
      )}
      <div className="absolute right-6 top-5 z-20 flex h-9 items-center gap-4">
        {hints && auto && <span className="px-1.5 font-mono text-[10px] text-goldtext" style={{ letterSpacing: "0.14em", boxShadow: "0 0 0 1px var(--gold)" }}>AUTO</span>}
        {hints && <span className="pointer-events-none font-mono text-[10px] text-t3" style={{ letterSpacing: "0.14em" }}>L 回看 · A 自动</span>}
        {preview && (
          <>
            {hints && <span aria-hidden className="h-4 w-px bg-line2" />}
            <span className="px-2 py-0.5 font-mono text-[10px] text-goldtext" style={{ letterSpacing: "0.16em", boxShadow: "0 0 0 1px var(--gold)" }}>PREVIEW · 试玩</span>
            <button type="button" aria-label="地图（M）" title="地图（M）" onClick={onMap} className="text-t2 transition-colors hover:text-t1"><MapIcon size={18} strokeWidth={1.5} /></button>
            {onExit && (
              <button type="button" onClick={onExit} className="btn-glass h-9 gap-2 px-3.5 text-[13px]">
                <LogOut size={14} strokeWidth={1.5} />退出试玩
              </button>
            )}
          </>
        )}
      </div>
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
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(var(--scrim-rgb),0.72)] backdrop-blur-[6px] fade-in" onClick={onClose}>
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
