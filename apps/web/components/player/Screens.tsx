"use client";
// 游玩的各个画面（界面设计 v4 影院式）：标题画面、场景（对白 + 选项）、结局画面、菜单、试玩小地图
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
      <Backdrop url={cover} seed={g.story.title} palette={g.story.palette} slow />
      {/* 影院式：左侧压暗、底部压暗，片名左对齐 */}
      <div className="absolute inset-0" style={{ background: "linear-gradient(90deg, rgba(10,13,22,0.9) 0%, rgba(10,13,22,0.62) 38%, rgba(10,13,22,0.08) 72%), linear-gradient(0deg, rgba(10,13,22,0.7) 0%, rgba(10,13,22,0) 40%)" }} />
      <span className="absolute left-[5.5vw] top-6 inline-flex items-end gap-px text-white" aria-hidden>
        <b className="text-lg font-bold" style={{ letterSpacing: "-0.8px" }}>In</b><i className="font-logo text-[21px]">Play</i>
      </span>
      <div className="absolute bottom-[13vh] left-[5.5vw] flex max-w-[680px] flex-col gap-5">
        <span className="pl-label">NOW PLAYING</span>
        <h1 className="m-0 font-story text-[64px] leading-[1.15] text-white rise" style={{ fontWeight: 700, letterSpacing: "1px" }}>{g.story.title}</h1>
        {g.story.logline && <p className="m-0 max-w-[620px] text-[17px] leading-[1.7] rise" style={{ color: "rgba(255,255,255,0.78)", animationDelay: "80ms" }}>{g.story.logline}</p>}
        <p className="num m-0 text-[13px] rise" style={{ color: "rgba(255,255,255,0.6)", animationDelay: "160ms" }}>约 {minutes ?? 5} 分钟　·　{endings} 个结局</p>
        {resume ? (
          <div className="mt-2.5 flex flex-col items-start gap-4 rise" style={{ animationDelay: "240ms" }}>
            <div className="flex gap-3">
              <button onClick={resume.onResume} autoFocus className="pl-start"><i className="pl-tri" />继续游玩</button>
              <button onClick={onStart} className="pl-ghost h-[54px] px-7 text-[15px]">从头开始</button>
            </div>
            <span className="text-xs" style={{ color: "rgba(255,255,255,0.6)" }}>
              上次停在「{resume.title}」· 已经过 {resume.scenes} 个场景
            </span>
          </div>
        ) : (
          <div className="mt-2.5 rise" style={{ animationDelay: "240ms" }}>
            <button onClick={onStart} autoFocus className="pl-start"><i className="pl-tri" />开始</button>
          </div>
        )}
      </div>
      {onExit && (
        <button type="button" onClick={onExit} className="pl-btn absolute right-6 top-6 z-20">
          <LogOut size={14} strokeWidth={1.5} />退出试玩
        </button>
      )}
      <p className="absolute bottom-7 left-[5.5vw] right-[5.5vw] m-0 text-xs" style={{ color: "rgba(255,255,255,0.45)" }}>{preview ? AI_NOTE : `${AI_NOTE} · ${TRACK_NOTE}`}</p>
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

/** 对白：像电影字幕，白色宋体叠在画面暗部；说话的人用圆形头像和名字 */
export function Dialogue({ seg, chars, typing, onTyped }: { seg: Segment; chars: PChar[]; typing: boolean; onTyped: () => void }) {
  const c = seg.speaker ? chars.find((x) => x.id === seg.speaker) : undefined;
  return (
    <div className="flex max-w-[820px] items-start gap-4 fade-in" key={seg.text}>
      {c && (
        <span className="mt-1 h-12 w-12 shrink-0 overflow-hidden rounded-full bg-bg2" style={{ boxShadow: "0 0 0 2px rgba(255,255,255,0.6)" }}>
          {c.avatar_url
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={c.avatar_url} alt={c.name} className="h-full w-full object-cover" />
            : <ArtPlaceholder seed={c.name} className="h-full w-full" shimmer={false} />}
        </span>
      )}
      <div className="min-w-0">
        {c && <p className="pl-label m-0 mb-3">{c.name}</p>}
        <p className="m-0 font-story text-[26px] leading-[1.65]"
          style={{ fontWeight: 500, textShadow: "0 2px 18px rgba(0,0,0,0.35)", color: seg.narration || !c ? "rgba(255,255,255,0.85)" : "#fff" }}>
          {c ? "“" : ""}<TypeLine text={seg.text} skip={!typing} onDone={onTyped} />{c ? "”" : ""}
        </p>
      </div>
    </div>
  );
}

/** 选项：编号 + 文字 + 箭头的半透明条；悬停和选中变成白底 */
export function ChoiceList({ choices, chosen, onChoose, knowledge }: { choices: PEdge[]; chosen: string | null; onChoose: (id: string) => void; knowledge?: SnapshotKnowledge | null }) {
  return (
    <ol className="m-0 flex list-none flex-col gap-2.5 p-0">
      {choices.map((e, i) => (
        <li key={e.id} className="rise" style={{ animationDelay: `${i * 80}ms` }}>
          <button onClick={() => !chosen && onChoose(e.id)} disabled={!!chosen}
            className={clsx("pl-opt", chosen === e.id && "on", chosen && chosen !== e.id && "opacity-0")}>
            <span className="n">{String(i + 1).padStart(2, "0")}</span>
            <span className="min-w-0 flex-1">{e.label}{e.quote_source && <QuoteNote k={knowledge} cite={e.quote_source} />}</span>
            <span className="ar" aria-hidden>→</span>
          </button>
        </li>
      ))}
    </ol>
  );
}
const ENDING_TONE: Record<string, { label: string; txt: string; c: string }> = {
  good: { label: "GOOD ENDING · 好结局", txt: "text-good", c: "var(--moss)" },
  neutral: { label: "OPEN ENDING · 中性结局", txt: "text-t1", c: "var(--text-3)" },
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

/** 结局画面（v4 影院式）：左边是结局名、用时和占比、出局原因和按钮；右边纸面卡片里是复盘、你的路线和结局图鉴 */
export function EndingScreen({ node, palette, isAuthor, preview, info, untracked, onRewind, onReplay, onShare, onLobby, onData, onEdit }:
  { node: PNode; palette?: string[]; isAuthor: boolean; preview: boolean; info: EndingInfo; untracked: boolean;
    onRewind: () => void; onReplay: () => void; onShare: () => void; onLobby: () => void; onData: () => void; onEdit: () => void }) {
  const t = node.is_gameover ? ENDING_TONE.gameover : ENDING_TONE[node.ending_type ?? "neutral"] ?? ENDING_TONE.neutral;
  const mins = Math.floor(info.elapsedMs / 60000), secs = Math.floor((info.elapsedMs % 60000) / 1000);
  const time = `${mins}:${String(secs).padStart(2, "0")}`;
  const dim = { color: "rgba(255,255,255,0.72)" };
  return (
    <div className="absolute inset-0 fade-in" style={{ animationDuration: "1200ms" }}>
      <Backdrop url={node.image_url} seed={node.id} palette={palette} slow />
      <div className="absolute inset-0" style={{ background: "linear-gradient(90deg, rgba(10,13,22,0.9) 0%, rgba(10,13,22,0.62) 45%, rgba(10,13,22,0.4) 100%)" }} />
      <span className="absolute left-[5.5vw] top-6 z-10 text-xs" style={{ color: "rgba(255,255,255,0.55)" }}>FIN · {time}</span>

      <div className="relative flex h-full items-center gap-10 overflow-y-auto px-[5.5vw] py-16">
        {/* 左：结局 */}
        <div className="flex min-w-0 flex-1 flex-col gap-[18px]">
          <span className="pl-label rise">THE END · {roman(info.index)} / {roman(info.total)}</span>
          <div className="rise" style={{ animationDelay: "160ms" }}>
            <FitTitle as="h2" text={node.title} max={88} min={44} className="!font-story !text-white" style={{ fontWeight: 700, letterSpacing: "0.06em" }} />
          </div>
          <span className={clsx("self-start rounded-full bg-[rgba(255,255,255,0.12)] px-3 py-1 text-[11px] font-medium rise", t.txt)} style={{ animationDelay: "320ms" }}>{t.label}</span>
          <p className="m-0 text-[15px] rise" style={{ ...dim, animationDelay: "380ms" }}>
            {info.share !== null && <>你和 <b className="num font-semibold text-white">{Math.round(info.share * 100)}%</b> 的玩家走到了这里 · </>}
            用时 <b className="num font-semibold text-white">{time}</b>
            {info.share === null && <> · 经过 <b className="num font-semibold text-white">{info.route.length}</b> 个场景</>}
            {untracked && <span className="ml-3 text-xs" style={{ color: "rgba(255,255,255,0.5)" }}>这一局没有记录</span>}
          </p>
          {node.is_gameover && <GameoverCard reason={node.ending_reason} cite={node.ending_citation} rule={info.rule ?? null} k={info.knowledge} />}
          <div className="mt-3 flex flex-wrap items-center gap-2.5 rise" style={{ animationDelay: "720ms" }}>
            {info.branch && <button type="button" onClick={onRewind} className="pl-start !h-[46px] !px-[22px] !text-sm">回到上一个分岔点</button>}
            <button type="button" onClick={onReplay} className={info.branch ? "pl-ghost" : "pl-start !h-[46px] !px-[22px] !text-sm"}>{info.branch ? "从头再玩" : "再玩一次"}</button>
            {!preview && <button type="button" onClick={onShare} className="pl-ghost">分享这个结局</button>}
            {preview
              ? <button type="button" onClick={onEdit} className="pl-ghost">回到编辑</button>
              : <button type="button" onClick={onLobby} className="pl-ghost">返回大厅</button>}
            {isAuthor && !preview && <button type="button" onClick={onData} className="pl-ghost">查看数据</button>}
          </div>
        </div>

        {/* 右：纸面卡片（浅色主题变量） */}
        <div data-theme="light" className="pl-paper flex max-h-full w-[540px] shrink-0 flex-col gap-6 overflow-y-auto px-[30px] py-7 rise" style={{ animationDelay: "480ms" }}>
          <RecapList items={info.recap ?? []} k={info.knowledge} />
          <section aria-label="你的路线">
            <h3 className="m-0 mb-3 text-xs font-normal text-t3">YOUR CUT · 你的路线</h3>
            <ol className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0 text-[13px]">
              {info.route.map((r, i) => {
                const last = i === info.route.length - 1;
                const br = info.branch?.id === r.id && !last;
                return (
                  <li key={`${r.id}-${i}`} className="flex items-center gap-1.5">
                    <button type="button" disabled={!br} onClick={br ? onRewind : undefined} title={br ? "从这里重选" : undefined}
                      className={clsx("chip !h-7", last && (node.is_gameover || node.ending_type === "bad") ? "!border-transparent !bg-[var(--soft-bad)] !text-bad"
                        : last ? "!border-transparent !bg-[var(--soft-good)] !text-good" : br ? "!border-gold !text-t1" : "")}>
                      {r.title}
                    </button>
                    {!last && <span aria-hidden className="text-t3">›</span>}
                  </li>
                );
              })}
            </ol>
            {info.branch && <p className="m-0 mt-2 text-xs text-t3">点描边的那一步 · 从这里重选</p>}
          </section>
          <section aria-label="结局图鉴">
            <h3 className="m-0 mb-3 text-xs font-normal text-t3">结局图鉴</h3>
            <div className="grid grid-cols-4 gap-2">
              {info.gallery.map((e, i) => e.unlocked ? (
                <div key={e.id} className="relative h-[92px] overflow-hidden rounded-xl"
                  style={{ boxShadow: e.id === node.id ? "0 0 0 2px var(--gold)" : undefined }}>
                  {e.image
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={e.image} alt="" className="photo h-full w-full object-cover" />
                    : <ArtPlaceholder seed={e.id} palette={palette} className="h-full w-full" shimmer={false} />}
                  <span className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(10,13,22,0.1), rgba(10,13,22,0.78))" }} />
                  <span className="absolute bottom-2 left-2.5 right-2 flex flex-col text-left text-white">
                    <b className="truncate text-xs font-semibold">{e.title}</b>
                    <span className="text-[10px] opacity-75">{roman(i + 1)} · 已解锁</span>
                  </span>
                </div>
              ) : (
                <div key={e.id} className="flex h-[92px] flex-col justify-between rounded-xl border border-dashed border-line2 px-2.5 py-2 text-left">
                  <span className="text-xs text-t3">{roman(i + 1)} · {ENDING_EN[e.type] ?? "OPEN"}</span>
                  <span className="line-clamp-2 text-[11px] leading-snug text-t3">{e.hint ?? "还有一条路通向这里"}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
      <p className="absolute bottom-5 left-[5.5vw] z-10 m-0 text-[11px]" style={{ color: "rgba(255,255,255,0.45)" }}>{AI_NOTE}</p>
    </div>
  );
}
/** 换幕：黑场中间一行幕名，停 1.2 秒（界面设计 7.2） */
export function ActCard({ label }: { label: { en: string; zh: string } | null }) {
  if (!label) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-[76] flex flex-col items-center justify-center gap-3 fade-in" style={{ animationDuration: "400ms" }}>
      <span className="pl-label">{label.en}</span>
      <span className="font-story text-[34px] text-white" style={{ fontWeight: 700, letterSpacing: "0.3em" }}>{label.zh}</span>
    </div>
  );
}

/** 回看（L）：本局读过的场景和对白 */
export function Backlog({ entries, onClose }: { entries: { title: string; segs: (Segment & { speakerName?: string })[] }[]; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[70] flex justify-end bg-[rgba(var(--scrim-rgb),0.55)] fade-in" style={{ animationDuration: "200ms" }} onClick={onClose} role="dialog" aria-label="回看">
      <div className="glass m-4 flex w-[520px] flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-line px-7 py-5">
          <span className="kicker">BACKLOG · 回看</span>
          <span className="text-xs text-t3"><span className="pl-key">L</span>/ <span className="pl-key">ESC</span>关闭</span>
        </div>
        <div className="flex-1 overflow-y-auto px-7 py-6">
          {entries.map((e, i) => (
            <section key={i} className="mb-7">
              <h4 className="m-0 mb-3 text-xs font-medium text-t2">SC.{String(i + 1).padStart(2, "0")} · {e.title}</h4>
              {e.segs.map((sg, k) => (
                <p key={k} className={clsx("m-0 mb-2.5 font-story text-[15px] leading-[1.8]", sg.narration || !sg.speaker ? "text-t2" : "text-t1")}>
                  {sg.speakerName && <span className="mr-2 font-sans text-xs font-semibold text-t3">{sg.speakerName}</span>}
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
  const item = "pl-ghost !h-12 w-[260px] !text-[15px]";
  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-3 bg-[rgba(10,13,22,0.72)] backdrop-blur-[10px] fade-in" style={{ animationDuration: "240ms" }}
      role="dialog" aria-label="已暂停" onClick={(e) => e.stopPropagation()}>
      <span className="pl-label">PAUSED</span>
      <span className="mb-4 font-story text-[30px] text-white" style={{ fontWeight: 700, letterSpacing: "0.1em" }}>已暂停</span>
      <button className="pl-start !h-12 w-[260px] !text-[15px]" onClick={onResume} autoFocus>继续</button>
      {preview
        ? <button className={item} onClick={onEdit}>退出试玩，回到编辑</button>
        : !ending && <button className={item} onClick={onSaveExit}>保存进度并退出</button>}
      <button className={item} onClick={onRestart}>重新开始</button>
      {!preview && <button className="mt-1 text-sm text-[rgba(255,255,255,0.6)] hover:text-white" onClick={onLobby}>不保存，返回大厅</button>}
      {!preview && !ending && <span className="mt-2 text-xs text-[rgba(255,255,255,0.5)]">进度保存在这台设备上，下次打开这个故事可以接着玩</span>}
    </div>
  );
}

export function TopIcons({ preview, menu = true, hints = true, auto = false, onMenu, onMap, onExit }:
  { preview: boolean; menu?: boolean; hints?: boolean; auto?: boolean; onMenu: () => void; onMap: () => void; onExit?: () => void }) {
  return (
    <>
      {menu && (
        <button type="button" aria-label="暂停（Esc）" title="暂停（Esc）" onClick={onMenu}
          className="pl-btn absolute left-6 top-6 z-20">
          <Pause size={13} strokeWidth={2} />暂停
        </button>
      )}
      <div className="absolute right-6 top-6 z-20 flex h-[34px] items-center gap-4">
        {hints && auto && <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[#141b2d]">AUTO</span>}
        {hints && <span className="pointer-events-none text-xs text-[rgba(255,255,255,0.7)]"><span className="pl-key">L</span>回看　·　<span className="pl-key">A</span>自动</span>}
        {preview && (
          <>
            {hints && <span aria-hidden className="h-4 w-px bg-line2" />}
            <span className="rounded-full bg-[rgba(255,255,255,0.14)] px-2.5 py-0.5 text-[11px] font-medium text-white">PREVIEW · 试玩</span>
            <button type="button" aria-label="地图（M）" title="地图（M）" onClick={onMap} className="pl-btn !w-[34px] !justify-center !px-0"><MapIcon size={16} strokeWidth={1.6} /></button>
            {onExit && (
              <button type="button" onClick={onExit} className="pl-btn">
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
      <div className="glass max-h-[80vh] w-[min(1100px,90vw)] p-6" onClick={(e) => e.stopPropagation()}>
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
                <rect x={p.x} y={p.y} width={NODE_W} height={NODE_H} rx={16}
                  style={{ fill: cur ? "var(--gold)" : "var(--bg-2)", stroke: cur ? "var(--gold)" : visited.has(n.id) ? "var(--teal)" : "var(--line)", strokeWidth: cur ? 4 : 2 }} />
                <text x={p.x + 16} y={p.y + NODE_H / 2 + 8} style={{ fill: cur ? "var(--btn-ink)" : "var(--text-1)", fontSize: 22, fontFamily: "Inter, 'Noto Sans SC', sans-serif" }}>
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
