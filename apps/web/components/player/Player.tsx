"use client";
// 播放器（界面设计第 7 节、工程架构设计 11.7–11.8）
// - 正式游玩：GET /play/{storyId}，永远播放当前发布版本；Tracker 记录埋点，进度存在本机（暂停退出后回来可以继续）
// - 试玩：读取草稿（GET /stories/{id}/graph），不创建 Tracker、不发任何 /api/play/* 请求
// - 键盘：空格 / Enter 下一句；1–4 选择；Esc 暂停；M 小地图（只在试玩）
import clsx from "clsx";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EmptyState, LoadingRing } from "@/components/ui/Decor";
import { TopToast } from "@/components/ui/Misc";
import { ApiError, community, kb as kbApi, play as playApi, stories } from "@/lib/api";
import { ACT_NAMES, roman } from "@/lib/format";
import * as E from "@/lib/player/engine";
import { Tracker } from "@/lib/tracking/tracker";
import { COVER_KEY } from "../lobby/StoryCard";
import { grade } from "@/lib/player/grade";
import { InputQuestion, VerdictCard } from "./Knowledge";
import { ActCard, Backdrop, Backlog, ChoiceList, Dialogue, EndingScreen, PlayMenu, PreviewMiniMap, TitleScreen, TopIcons, type EndingInfo } from "./Screens";
import { SharePoster } from "./SharePoster";

const actLabel = (act?: string | null) => (act && ACT_NAMES[act] ? { en: `ACT ${roman(Number(act.replace("act", "")))}`, zh: ACT_NAMES[act] } : null);

/** 已解锁的结局：记在本机，打开故事时再和服务端记录的（这个账号或访客在任何一局到达过的）合并 */
const unlockedKey = (sid: string) => `inplay.endings.${sid}`;
function readUnlocked(sid: string): string[] {
  try { return JSON.parse(localStorage.getItem(unlockedKey(sid)) ?? "[]"); } catch { return []; }
}
function addUnlocked(sid: string, id: string) {
  try { localStorage.setItem(unlockedKey(sid), JSON.stringify([...new Set([...readUnlocked(sid), id])])); } catch { /* 忽略 */ }
}

/** 结局占比至少要有这么多已完成的局才显示"你和 N% 的玩家" */
const MIN_SHARE_SAMPLE = 5;

/** 从 from 出发能不能走到 target */
function reaches(g: E.PlayableGraph, from: string, target: string, seen = new Set<string>()): boolean {
  if (from === target) return true;
  if (seen.has(from)) return false;
  seen.add(from);
  return E.choices(g, from).some((e) => reaches(g, e.to, target, seen));
}

type Loaded = { g: E.PlayableGraph; versionId: string | null; isAuthor: boolean; minutes: number | null; cover: string | null };

export function Player({ storyId }: { storyId: string }) {
  const router = useRouter();
  const sp = useSearchParams();
  const preview = sp.get("mode") === "preview";
  const fromParam = sp.get("from")?.replace(/^node:/, "") ?? null;
  const srcParam = sp.get("src");
  const source = srcParam === "community" || srcParam === "link" ? srcParam : "direct";

  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<"gone" | "notfound" | "network" | null>(null);
  const [st, setSt] = useState<E.PlayerState | null>(null);
  const [typing, setTyping] = useState(true);
  const [chosen, setChosen] = useState<string | null>(null);
  const [black, setBlack] = useState(true);
  const [menu, setMenu] = useState(false);
  const [map, setMap] = useState(false);
  const [backlog, setBacklog] = useState(false);
  const [auto, setAuto] = useState(false);
  const [act, setAct] = useState<{ en: string; zh: string } | null>(null);
  const [untracked, setUntracked] = useState(false);
  const [shares, setShares] = useState<{ completed: number; endings: Record<string, number | null> } | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: "info" | "warn"; at: number } | null>(null);
  // 上次没玩完的进度（本机保存）：标题画面上让玩家选"继续"还是"从头开始"
  const [saved, setSaved] = useState<string[] | null>(null);
  const [poster, setPoster] = useState(false);
  const [feedback, setFeedback] = useState<E.VerdictNote | null>(null);
  const startedAt = useRef(Date.now());
  const tracker = useRef<Tracker | null>(null);

  // —— 加载 ——
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let loaded: Loaded;
        if (preview) {
          const [d, kp] = await Promise.all([stories.graph(storyId), kbApi.preview(storyId).catch(() => null)]);
          const g = E.toPlayable(d, kp);
          loaded = { g, versionId: null, isAuthor: true, minutes: null,
            cover: d.graph.nodes.find((n) => n.is_start)?.image_url ?? d.graph.nodes.find((n) => n.image_url)?.image_url ?? null };
        } else {
          const p = await playApi.get(storyId);
          let cover: string | null = null;
          try { cover = sessionStorage.getItem(COVER_KEY); sessionStorage.removeItem(COVER_KEY); } catch { /* 忽略 */ }
          if (!cover) cover = await community.get(storyId).then((c) => c.cover_url).catch(() => null);
          loaded = { g: E.fromPublished(p.graph), versionId: p.version_id, isAuthor: p.is_author, minutes: p.minutes, cover };
        }
        if (cancelled) return;
        setData(loaded);
        // 换设备或清了浏览器数据：从服务端补回已解锁的结局
        if (!preview) void playApi.progress(storyId).then((r) => r.endings.forEach((id) => addUnlocked(storyId, id))).catch(() => undefined);
        // 结局占比先取一次：到结局时直接显示，不等网络（到结局时再刷新一次）
        if (!preview) void playApi.endingShares(storyId).then(setShares).catch(() => undefined);
        const g = loaded.g;
        // 上次暂停退出（或刷新、关掉页面）时没玩完：停在标题画面，让玩家选继续还是从头开始
        const resumed = !preview && loaded.versionId ? Tracker.resumable(loaded.versionId) : null;
        if (!preview && loaded.versionId) tracker.current = new Tracker({ storyId, versionId: loaded.versionId, source });
        if (resumed && resumed.every((id) => E.node(g, id))) {
          setSaved(resumed);
          setSt(E.start(g));
        } else if (preview && fromParam) {
          setSt(E.begin(E.start(g, fromParam)));
        } else {
          setSt(E.start(g));
        }
      } catch (e) {
        if (cancelled) return;
        if (e instanceof ApiError && e.status === 404) setError(preview ? "notfound" : "gone");
        else setError("network");
      } finally {
        if (!cancelled) setTimeout(() => setBlack(false), 60);
      }
    })();
    return () => {
      cancelled = true;
      tracker.current?.dispose();
      tracker.current = null;
    };
  }, [storyId, preview]); // eslint-disable-line react-hooks/exhaustive-deps

  // 大厅封面放大的过渡层：游玩页面准备好后再移除（编译慢时不会闪回大厅）
  useEffect(() => {
    if (data || error) document.getElementById("inplay-zoom")?.remove();
  }, [data, error]);

  const g = data?.g;
  const cur = g && st ? E.node(g, st.nodeId) : undefined;
  const segs = E.segments(cur);
  const seg = st ? segs[Math.min(st.segIndex, segs.length - 1)] : undefined;
  const choices = g && st ? E.choices(g, st.nodeId) : [];

  // —— 埋点：进入节点、到达结局 ——
  useEffect(() => {
    if (!st || st.phase === "title") return;
    tracker.current?.enterNode(st.nodeId);
  }, [st?.nodeId, st?.phase === "title"]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (st?.phase !== "ending") return;
    tracker.current?.reachEnding(st.nodeId);
    addUnlocked(storyId, st.nodeId);
    if (!preview) void playApi.endingShares(storyId).then(setShares).catch(() => undefined);
  }, [st?.phase, st?.nodeId, storyId, preview]);

  // —— 结局画面的数据：第几个结局、你的路线、最后一个分岔点、结局图鉴（未解锁的给一句提示） ——
  const endingInfo = useMemo<EndingInfo | null>(() => {
    if (!g || !st || st.phase !== "ending") return null;
    // 出局结局不进结局图鉴（不占作者设定的结局名额）
    const endings = g.nodes.filter((n) => n.is_ending && (!n.is_gameover || n.id === st.nodeId));
    const route = st.path.map((id) => ({ id, title: E.node(g, id)?.title ?? "" }));
    const branchId = [...st.path].slice(0, -1).reverse().find((id) => E.choices(g, id).length >= 2) ?? null;
    const unlocked = new Set([...readUnlocked(storyId), st.nodeId]);
    const hintFor = (target: string) => {
      for (const id of [...st.path].slice(0, -1).reverse()) {
        const taken = st.path[st.path.indexOf(id) + 1];
        if (E.choices(g, id).some((e) => e.to !== taken && reaches(g, e.to, target))) return `也许在「${E.node(g, id)?.title}」换一个选择`;
      }
      return null;
    };
    return {
      index: Math.max(1, endings.findIndex((n) => n.id === st.nodeId) + 1),
      total: endings.length,
      route,
      branch: branchId ? { id: branchId, title: E.node(g, branchId)?.title ?? "" } : null,
      gallery: endings.map((n) => ({ id: n.id, title: n.title, type: n.ending_type ?? "neutral", image: n.image_url,
        unlocked: unlocked.has(n.id), hint: unlocked.has(n.id) ? null : hintFor(n.id) })),
      elapsedMs: Date.now() - startedAt.current,
      share: shares && shares.completed >= MIN_SHARE_SAMPLE ? shares.endings[st.nodeId] ?? null : null,
      knowledge: g.knowledge ?? null,
      recap: E.recap(g, st.path),
      rule: (() => {
        const cur = E.node(g, st.nodeId);
        const ref = cur?.points?.[0] ?? g.edges.find((e) => e.to === st.nodeId && st.path.includes(e.from))?.assessment?.point;
        return ref ? g.knowledge?.points[ref]?.must_rule ?? null : null;
      })(),
    };
  }, [g, st, storyId, shares]);

  // —— 预加载下一步可能去的节点的图片 ——
  useEffect(() => {
    if (!g || !st) return;
    for (const url of E.upcomingImages(g, st.nodeId)) {
      const im = new Image();
      im.src = url;
    }
  }, [g, st?.nodeId]); // eslint-disable-line react-hooks/exhaustive-deps

  const fade = useCallback((fn: () => void, ms = 300) => {
    setBlack(true);
    setTimeout(() => { fn(); setTimeout(() => setBlack(false), 40); }, ms);
  }, []);

  // 防止重复开始：快速点两次"开始"、或焦点在按钮上按 Enter（按钮 click + 全局键盘各触发一次）会建两局
  const starting = useRef(false);
  const startPlay = useCallback(async () => {
    if (!g || starting.current) return;
    starting.current = true;
    try {
      // 有保存的进度时，"从头开始"会先接上那一局再结束它（记为放弃），然后开一局新的
      if (tracker.current && !tracker.current.sessionId) {
        await tracker.current.start();
        if (saved) await tracker.current.restart();
      }
    } catch { /* 埋点失败不影响游玩 */ }
    setSaved(null);
    startedAt.current = Date.now();
    fade(() => { setSt(E.begin(E.start(g))); setTyping(true); starting.current = false; }, 480);
  }, [g, fade, saved]);

  /** 继续上次的进度：接上同一局，回到上次停下的那一幕 */
  const resumePlay = useCallback(async () => {
    if (!g || !saved || starting.current) return;
    starting.current = true;
    try {
      if (tracker.current && !tracker.current.sessionId) await tracker.current.start();
    } catch { /* 埋点失败不影响游玩 */ }
    const path = saved;
    setSaved(null);
    startedAt.current = Date.now();
    fade(() => { setSt(E.jumpTo(g, E.start(g), path.at(-1)!, path)); setTyping(true); starting.current = false; }, 480);
  }, [g, fade, saved]);

  const advance = useCallback(() => {
    if (!g || !st || menu || map) return;
    if (st.phase === "title") return void (saved ? resumePlay() : startPlay());
    if (st.phase !== "lines") return;
    if (typing) return setTyping(false);
    setSt(E.next(g, st));
    setTyping(true);
  }, [g, st, typing, menu, map, startPlay, resumePlay, saved]);

  /** 选完之后走到下一幕（有判定提示时，等玩家看完点"继续"再走） */
  const go = useCallback((edgeId: string) => {
    if (!g || !st) return;
    setFeedback(null);
    const to = g.edges.find((e) => e.id === edgeId)?.to;
    const from = E.node(g, st.nodeId), next = to ? E.node(g, to) : undefined;
    // 换幕：黑场中间一行幕名，停 1.2 秒
    const label = next && !next.is_ending && next.act_ref !== from?.act_ref ? actLabel(next.act_ref) : null;
    if (label && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setTimeout(() => {
        setBlack(true);
        setTimeout(() => { setSt((s) => (s ? E.choose(g, s, edgeId) : s)); setChosen(null); setTyping(true); setAct(label); }, 300);
        setTimeout(() => { setAct(null); setBlack(false); }, 1500);
      }, 420);
      return;
    }
    setTimeout(() => fade(() => { setSt((s) => (s ? E.choose(g, s, edgeId) : s)); setChosen(null); setTyping(true); }), 420);
  }, [g, st, fade]);

  const choose = useCallback((edgeId: string, meta?: { passed: boolean; hits: string[] }) => {
    if (!g || !st || st.phase !== "choices" || chosen) return;
    setChosen(edgeId);
    tracker.current?.choose(st.nodeId, edgeId, meta);
    // 知识库故事：选项有判定（合规 / 有风险 / 违规）时，先停下来给出依据的原文，玩家点"继续"再往下走
    const note = E.verdictNote(g, edgeId, meta?.passed);
    if (note) { setTimeout(() => setFeedback(note), 260); return; }
    go(edgeId);
  }, [g, st, chosen, go]);

  /** 填写题：本地判分，走答对 / 答错的那条出边；只上报判分结果（不上报原文） */
  const answer = useCallback((text: string) => {
    if (!g || !st || !cur?.interaction) return;
    const r = grade(text, cur.interaction.answer_rule);
    const e = E.inputEdge(g, st.nodeId, r.passed) ?? choices[0];
    if (!e) return;
    if (!E.verdictNote(g, e.id, r.passed)) setToast({ text: r.passed ? "回答符合要求" : "回答没有抓住要点", tone: r.passed ? "info" : "warn", at: Date.now() });
    choose(e.id, r);
  }, [g, st, cur, choices, choose]);

  const restart = useCallback(async () => {
    if (!g) return;
    setMenu(false);
    try {
      if (tracker.current) await tracker.current.restart();
      else if (!preview && data?.versionId) {
        // 重选过的一局不计入统计；从头再玩时重新开一局，正常计数
        tracker.current = new Tracker({ storyId, versionId: data.versionId, source });
        await tracker.current.start();
      }
    } catch { /* 忽略 */ }
    setUntracked(false);
    startedAt.current = Date.now();
    fade(() => { setSt(E.begin(E.start(g))); setTyping(true); }, 480);
  }, [g, fade, preview, data?.versionId, storyId, source]);

  /** 回到上一个分岔点：直接回到那一幕的选项。正式游玩时开一局回退局（只算玩家自己的进度，不进作者看板）；开不了就这一局不记录 */
  const rewind = useCallback(() => {
    if (!g || !st || !endingInfo?.branch) return;
    const id = endingInfo.branch.id;
    const idx = st.path.lastIndexOf(id);
    const t = tracker.current;
    if (t) {
      void t.rewind(id, st.path.slice(0, idx + 1)).catch(() => {
        t.dispose();
        if (tracker.current === t) tracker.current = null;
        setUntracked(true);
      });
    }
    const segs = E.segments(E.node(g, id));
    fade(() => { setSt({ nodeId: id, segIndex: Math.max(0, segs.length - 1), phase: "choices", path: st.path.slice(0, idx + 1) }); setTyping(false); }, 480);
  }, [g, st, endingInfo, fade]);

  const shareEnding = useCallback(() => setPoster(true), []);
  const copied = useCallback(() => setToast({ text: "已复制分享链接", tone: "info", at: Date.now() }), []);

  const toLobby = () => fade(() => router.push("/"), 300);
  /** 暂停并退出：进度留在本机，下次打开这个故事可以继续 */
  const saveAndExit = async () => {
    setMenu(false);
    try { await tracker.current?.pause(); } catch { /* 忽略 */ }
    fade(() => router.push("/"), 300);
  };
  const toEdit = () => fade(() => router.push(`/studio/${storyId}?focus=node:${st?.nodeId ?? ""}`), 240);
  const toData = () => router.push(`/dashboard/${storyId}`);

  // —— 自动播放（A）：一句读完停 1.6 秒自动下一句，遇到选项停下 ——
  useEffect(() => {
    if (!auto || !st || st.phase !== "lines" || typing || menu || map || backlog) return;
    const t = setTimeout(() => advance(), 1600);
    return () => clearTimeout(t);
  }, [auto, st, typing, menu, map, backlog, advance]);

  // —— 键盘 ——
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); if (poster) setPoster(false); else if (backlog) setBacklog(false); else if (map) setMap(false); else setMenu((m) => !m); return; }
      if (poster) return;
      if (menu) return;
      if ((e.key === "m" || e.key === "M") && preview) { setMap((v) => !v); return; }
      if ((e.key === "l" || e.key === "L") && st && st.phase !== "title") { setBacklog((v) => !v); return; }
      if ((e.key === "a" || e.key === "A") && st && st.phase !== "title" && st.phase !== "ending") { setAuto((v) => !v); return; }
      if (map || backlog) return;
      if (e.key === " " || e.code === "Space" || e.key === "Enter") {
        e.preventDefault();
        if (feedback) go(feedback.edgeId); else advance();
        return;
      }
      if (st?.phase === "choices" && !cur?.interaction && /^[1-4]$/.test(e.key)) {
        const c = choices[Number(e.key) - 1];
        if (c) choose(c.id);
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [advance, choose, choices, st, cur, menu, map, backlog, preview, poster, feedback, go]);

  // 回看：本局读过的场景（当前场景只到正在读的这一句）
  const backlogEntries = useMemo(() => {
    if (!g || !st || !backlog) return [];
    const name = (id?: string | null) => (id ? g.characters.find((c) => c.id === id)?.name : undefined);
    return st.path.map((id, i) => {
      const segs = E.segments(E.node(g, id));
      const upto = i === st.path.length - 1 && st.phase === "lines" ? st.segIndex + 1 : segs.length;
      return { title: E.node(g, id)?.title ?? "", segs: segs.slice(0, upto).map((sg) => ({ ...sg, speakerName: name(sg.speaker) })) };
    });
  }, [g, st, backlog]);

  if (error)
    return (
      <div data-theme="dark" className="h-screen bg-bg0">
        <EmptyState className="h-screen" title={error === "gone" ? "这个故事已经下架" : error === "notfound" ? "找不到这个故事" : "连接中断，请检查网络后再试"}>
          <Link href="/" className="text-sm text-goldtext hover:text-goldhi">返回大厅</Link>
        </EmptyState>
      </div>
    );
  if (!g || !st)
    return (
      <div data-theme="dark" className="fixed inset-0 flex flex-col items-center justify-center gap-5 bg-bg0 text-t1">
        <LoadingRing size={56} />
        <span className="kicker">LOADING</span>
        <span className="text-sm text-t3">{preview ? "正在载入草稿…" : "正在载入故事…"}</span>
      </div>
    );

  return (
    // 游玩画面始终深色（界面设计 4.8）
    <div data-theme="dark" className="fixed inset-0 select-none overflow-hidden bg-bg0 text-t1" onClick={(e) => {
      if ((e.target as HTMLElement).closest("button")) return;
      advance();
    }}>
      {st.phase === "title" && (
        <TitleScreen g={g} cover={data!.cover} minutes={data!.minutes} preview={preview} onStart={startPlay}
          resume={saved ? { title: E.node(g, saved.at(-1)!)?.title ?? "", scenes: saved.length, onResume: resumePlay } : null}
          onExit={preview ? toEdit : undefined} />
      )}

      {(st.phase === "lines" || st.phase === "choices") && cur && (
        <>
          <Backdrop url={cur.image_url} seed={cur.id} palette={g.story.palette} />
          <div className="absolute inset-x-0 bottom-0 h-[45%]" style={{ background: "linear-gradient(to bottom, rgba(var(--scrim-rgb),0) 0%, rgba(var(--scrim-rgb),0.75) 40%, rgba(var(--scrim-rgb),0.94) 100%)" }} />
          <TopIcons preview={preview} auto={auto} onMenu={() => setMenu(true)} onMap={() => setMap(true)} onExit={toEdit} />
          <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-12 px-[7vw] pb-[8vh]">
            <div className="min-h-[120px] flex-1">
              {seg && <Dialogue seg={seg} chars={g.characters} typing={typing && st.phase === "lines"} onTyped={() => setTyping(false)} />}
              {st.phase === "lines" && !typing && !auto && <p className="mt-4 font-mono text-[11px] text-t3 fade-in" style={{ letterSpacing: "0.12em" }}>点击或按空格继续</p>}
            </div>
            <div className={clsx("shrink-0", feedback ? "w-[500px]" : "w-[420px]")}>
              {st.phase === "choices" && (feedback
                ? <VerdictCard key={feedback.edgeId} note={feedback} onContinue={() => go(feedback.edgeId)} />
                : cur.interaction
                  ? <InputQuestion interaction={cur.interaction} disabled={!!chosen} onSubmit={answer} />
                  : <ChoiceList choices={choices} chosen={chosen} onChoose={(id) => choose(id)} knowledge={g.knowledge} />)}
            </div>
          </div>
        </>
      )}

      {st.phase === "ending" && cur && (
        endingInfo && <EndingScreen node={cur} palette={g.story.palette} isAuthor={data!.isAuthor} preview={preview} info={endingInfo} untracked={untracked}
          onRewind={rewind} onReplay={restart} onShare={shareEnding} onLobby={toLobby} onData={toData} onEdit={toEdit} />
      )}

      {/* 结局页左上角是 FIN 场记，不放菜单图标（Esc 仍能打开菜单）；试玩时保留右上角的地图 */}
      {st.phase === "ending" && preview && <TopIcons preview menu={false} hints={false} onMenu={() => setMenu(true)} onMap={() => setMap(true)} onExit={toEdit} />}

      <PlayMenu open={menu} preview={preview} ending={st.phase === "ending"} onResume={() => setMenu(false)} onRestart={restart}
        onSaveExit={saveAndExit} onLobby={toLobby} onEdit={toEdit} />
      {poster && cur && endingInfo && (
        <SharePoster storyId={storyId} storyTitle={g.story.title} ending={cur} info={endingInfo} palette={g.story.palette}
          onClose={() => setPoster(false)} onCopied={copied} />
      )}
      {backlog && <Backlog entries={backlogEntries} onClose={() => setBacklog(false)} />}
      <ActCard label={act} />
      <TopToast toast={toast} />
      {map && preview && (
        <PreviewMiniMap g={g} current={st.nodeId} path={st.path} onClose={() => setMap(false)}
          onJump={(id) => { setMap(false); fade(() => { setSt(E.jumpTo(g, st, id)); setTyping(true); }); }} />
      )}
      <div className={clsx("blackout", black ? "opacity-100" : "opacity-0")} />
    </div>
  );
}
