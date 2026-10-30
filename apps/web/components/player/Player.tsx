"use client";
// 播放器（界面设计第 7 节、工程架构设计 11.7–11.8）
// - 正式游玩：GET /play/{storyId}，永远播放当前发布版本；Tracker 记录埋点（刷新页面继续同一局）
// - 试玩：读取草稿（GET /stories/{id}/graph），不创建 Tracker、不发任何 /api/play/* 请求
// - 键盘：空格 / Enter 下一句；1–4 选择；Esc 菜单；M 小地图（只在试玩）
import clsx from "clsx";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { EmptyState, Skeleton } from "@/components/ui/Decor";
import { ApiError, community, play as playApi, stories } from "@/lib/api";
import * as E from "@/lib/player/engine";
import { Tracker } from "@/lib/tracking/tracker";
import { COVER_KEY } from "../lobby/StoryCard";
import { Backdrop, ChoiceList, Dialogue, EndingScreen, PlayMenu, PreviewMiniMap, TitleScreen, TopIcons } from "./Screens";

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
  const tracker = useRef<Tracker | null>(null);

  // —— 加载 ——
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let loaded: Loaded;
        if (preview) {
          const d = await stories.graph(storyId);
          const g = E.toPlayable(d);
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
        const g = loaded.g;
        // 刷新页面：继续同一局
        const resumed = !preview && loaded.versionId ? Tracker.resumable(loaded.versionId) : null;
        if (!preview && loaded.versionId) {
          tracker.current = new Tracker({ storyId, versionId: loaded.versionId, source });
          if (resumed) await tracker.current.start();
        }
        if (resumed && E.node(g, resumed.at(-1)!)) {
          setSt(E.jumpTo(g, E.start(g), resumed.at(-1)!, resumed));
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
    if (st?.phase === "ending") tracker.current?.reachEnding(st.nodeId);
  }, [st?.phase, st?.nodeId]);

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
      if (tracker.current && !tracker.current.sessionId) await tracker.current.start();
    } catch { /* 埋点失败不影响游玩 */ }
    fade(() => { setSt((s) => E.begin(s ?? E.start(g))); setTyping(true); starting.current = false; }, 480);
  }, [g, fade]);

  const advance = useCallback(() => {
    if (!g || !st || menu || map) return;
    if (st.phase === "title") return void startPlay();
    if (st.phase !== "lines") return;
    if (typing) return setTyping(false);
    setSt(E.next(g, st));
    setTyping(true);
  }, [g, st, typing, menu, map, startPlay]);

  const choose = useCallback((edgeId: string) => {
    if (!g || !st || st.phase !== "choices" || chosen) return;
    setChosen(edgeId);
    tracker.current?.choose(st.nodeId, edgeId);
    setTimeout(() => fade(() => { setSt((s) => (s ? E.choose(g, s, edgeId) : s)); setChosen(null); setTyping(true); }), 420);
  }, [g, st, chosen, fade]);

  const restart = useCallback(async () => {
    if (!g) return;
    setMenu(false);
    try { await tracker.current?.restart(); } catch { /* 忽略 */ }
    fade(() => { setSt(E.begin(E.start(g))); setTyping(true); }, 480);
  }, [g, fade]);

  const toLobby = () => fade(() => router.push("/"), 300);
  const toEdit = () => fade(() => router.push(`/studio/${storyId}?focus=node:${st?.nodeId ?? ""}`), 240);
  const toData = () => router.push(`/dashboard/${storyId}`);

  // —— 键盘 ——
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); if (map) setMap(false); else setMenu((m) => !m); return; }
      if (menu) return;
      if ((e.key === "m" || e.key === "M") && preview) { setMap((v) => !v); return; }
      if (map) return;
      if (e.key === " " || e.code === "Space" || e.key === "Enter") { e.preventDefault(); advance(); return; }
      if (st?.phase === "choices" && /^[1-4]$/.test(e.key)) {
        const c = choices[Number(e.key) - 1];
        if (c) choose(c.id);
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [advance, choose, choices, st?.phase, menu, map, preview]);

  if (error)
    return (
      <EmptyState className="h-screen" title={error === "gone" ? "这个故事已经下架" : error === "notfound" ? "找不到这个故事" : "连接中断，请检查网络后再试"}>
        <Link href="/" className="text-sm text-gold hover:text-goldhi">返回大厅</Link>
      </EmptyState>
    );
  if (!g || !st)
    return <div className="fixed inset-0 bg-bg0"><Skeleton className="absolute inset-0" /></div>;

  return (
    <div className="fixed inset-0 select-none overflow-hidden bg-bg0" onClick={(e) => {
      if ((e.target as HTMLElement).closest("button")) return;
      advance();
    }}>
      {st.phase === "title" && <TitleScreen g={g} cover={data!.cover} minutes={data!.minutes} preview={preview} onStart={startPlay} />}

      {(st.phase === "lines" || st.phase === "choices") && cur && (
        <>
          <Backdrop url={cur.image_url} seed={cur.id} palette={g.story.palette} />
          <div className="absolute inset-x-0 bottom-0 h-[45%]" style={{ background: "linear-gradient(to bottom, rgba(11,13,16,0) 0%, rgba(11,13,16,0.75) 40%, rgba(11,13,16,0.94) 100%)" }} />
          <TopIcons preview={preview} onMenu={() => setMenu(true)} onMap={() => setMap(true)} />
          <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-12 px-[7vw] pb-[8vh]">
            <div className="min-h-[120px] flex-1">
              {seg && <Dialogue seg={seg} chars={g.characters} typing={typing && st.phase === "lines"} onTyped={() => setTyping(false)} />}
              {st.phase === "lines" && !typing && <p className="mt-4 text-xs text-t3 fade-in">点击或按空格继续</p>}
            </div>
            <div className="w-[420px] shrink-0">
              {st.phase === "choices" && <ChoiceList choices={choices} chosen={chosen} onChoose={choose} />}
            </div>
          </div>
        </>
      )}

      {st.phase === "ending" && cur && (
        <EndingScreen node={cur} palette={g.story.palette} isAuthor={data!.isAuthor} preview={preview}
          onReplay={restart} onLobby={toLobby} onData={toData} onEdit={toEdit} />
      )}

      {st.phase === "ending" && <TopIcons preview={preview} onMenu={() => setMenu(true)} onMap={() => setMap(true)} />}

      <PlayMenu open={menu} preview={preview} onResume={() => setMenu(false)} onRestart={restart} onLobby={toLobby} onEdit={toEdit} />
      {map && preview && (
        <PreviewMiniMap g={g} current={st.nodeId} path={st.path} onClose={() => setMap(false)}
          onJump={(id) => { setMap(false); fade(() => { setSt(E.jumpTo(g, st, id)); setTyping(true); }); }} />
      )}
      <div className={clsx("blackout", black ? "opacity-100" : "opacity-0")} />
    </div>
  );
}
