"use client";
// 故事工坊整体布局（界面设计 v4）：应用窗口；左侧工坊侧栏（故事卡片、创作步骤、视图、试玩 / 发布、⋯，可收起）+ 右侧圆角画布 + 抽屉 + 校验条
import { useQuery } from "@tanstack/react-query";
import { ReactFlowProvider } from "@xyflow/react";
import clsx from "clsx";
import { LayoutGroup, motion } from "framer-motion";
import { Check, ChevronDown, PanelLeftClose, PanelLeftOpen, Play, RefreshCw, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { LogoMark, ThemeToggle } from "@/components/ui/Brand";
import { Button } from "@/components/ui/Button";
import { EmptyState, Skeleton } from "@/components/ui/Decor";
import { Dropdown, TopToast } from "@/components/ui/Misc";
import { ConfirmDialog } from "@/components/ui/Overlay";
import { analytics, characters as charApi, friendly, graph as graphApi, jobs as jobsApi, publish as publishApi, render, stories } from "@/lib/api";
import { elapsed, OfflineBadge } from "@/components/ui/TaskCenter";
import { useStudio } from "@/lib/store/studio";
import type { Range, VersionOut } from "@/lib/types";
import { LIMITS } from "@inplay/story-schema";
import { useCollapsed } from "../lobby/AppFrame";
import { IDEA_KEY } from "../lobby/IdeaInput";
import { BriefDrawer } from "./brief/Brief";
import { CharacterDrawer } from "./characters/CharacterDrawer";
import { CharacterStage, CharacterStrip } from "./characters/CharacterStage";
import { DataPanel } from "./drawer/DataPanel";
import { EdgeDrawer, NodeDrawer } from "./drawer/NodeDrawer";
import { DataMap } from "./map/DataMap";
import { focusOn, StoryMap } from "./map/StoryMap";
import { PublishedBanner } from "./publish/PublishedBanner";
import { PublishModal } from "./publish/PublishModal";
import { Checklist, FilmStrip, remainingText, useWaiting, WaitingStage } from "./WaitingStage";
import { ApiSelect, remember } from "./ApiChoice";
import { stageAtLeast, allowedStep, maxStep, useStudioParams, type Step } from "./steps";
import { Stepper, UnpublishedBadge, ViewToggle } from "./stepper/Stepper";
import { VisibilityMenu } from "./stepper/VisibilityMenu";
import { ValidationBar } from "./ValidationBar";

const RANGES: { value: Range; label: string }[] = [
  { value: "today", label: "今天" }, { value: "7d", label: "近 7 天" }, { value: "30d", label: "近 30 天" }, { value: "all", label: "全部时间" },
];

function TitleEdit() {
  const s = useStudio();
  const [editing, setEditing] = useState(false);
  const title = s.brief?.title || s.detail?.story.title || "故事正在成形";
  const commit = async (v: string) => {
    setEditing(false);
    if (!v.trim() || v.trim() === title) return;
    try {
      await stories.patch(s.storyId!, { title: v.trim() });
      await s.refresh();
    } catch (e) {
      s.say(friendly(e), "warn");
    }
  };
  if (editing)
    return <input autoFocus defaultValue={title} maxLength={LIMITS.TITLE_MAX} onBlur={(e) => commit(e.target.value)}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setEditing(false); }}
      className="underline-input h-9 w-full text-[15px]" aria-label="故事标题" />;
  return (
    <button onClick={() => s.brief && setEditing(true)} title="点击修改标题" className="block max-w-full text-left text-[15px] font-semibold leading-snug text-t1 transition-colors hover:text-teal">
      {title}
    </button>
  );
}

const JOB_TEXT: Record<string, string> = { storyline: "故事线正在构思", visual: "画面正在显影", intent_characters: "角色正在登场",
  fill_node: "这一段正在落笔", render_node: "画面正在显影", avatar: "画像正在显影", complete_character: "角色正在补全", treatment: "文字版故事正在落笔" };

/** 顶栏下方的进度条（设计稿 A）：在做什么 │ 做到第几个 + 胶片格 │ 已用和预计还要 │ 清单 │ 取消 */
function ProgressLine() {
  const s = useStudio();
  const w = useWaiting();
  const [open, setOpen] = useState(false);
  if (!w.job) return null;
  const main = w.job;
  const label = w.label || JOB_TEXT[main.system] || "正在生成";
  const counts = w.items.filter((i) => i.state === "active" && i.count).map((i) => i.count);
  const cancellable = ["storyline", "visual", "intent_characters", "treatment"].includes(main.system);
  // 生成在后台进行：可以继续浏览、切换步骤、离开页面；需要时可以取消（已经生成好的内容保留）
  const cancel = async () => {
    try { await jobsApi.cancel(main.id); await s.refresh(); s.say("已取消，已经生成好的内容都保留着"); }
    catch (e) { s.say(friendly(e), "warn"); }
  };
  const sep = <span aria-hidden className="h-3 w-px bg-line2" />;
  return (
    <div className="relative">
      <div className="glass flex h-9 items-center gap-3 whitespace-nowrap !rounded-full px-4 text-[13px] fade-in">
        <span aria-hidden className="fluid h-3.5 w-3.5 animate-pulse" />
        <span key={label} className="font-medium text-t1 fade-in">{label}</span>
        {(counts.length > 0 || w.film) && sep}
        {counts.length > 0 && <span className="num text-xs text-t1">{counts.join(" · ")}</span>}
        {w.film && <FilmStrip small done={w.film.done} total={w.film.total} />}
        {sep}
        <span className="num text-xs text-t3">已用 {elapsed(main.created_at, w.now)}{w.remaining && <> · <span className="text-t1">{remainingText(w.remaining)}</span></>}</span>
        {w.items.length > 0 && (
          <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}
            className="flex items-center gap-1 text-xs text-t3 transition-colors hover:text-t1">
            清单<ChevronDown size={12} className={clsx("transition-transform", open && "rotate-180")} />
          </button>
        )}
        {cancellable && (
          <button type="button" onClick={() => void cancel()} className="text-xs text-t3 underline-offset-2 hover:text-bad hover:underline">取消</button>
        )}
      </div>
      {open && w.items.length > 0 && (
        <div className="glass absolute left-1/2 top-11 w-[300px] -translate-x-1/2 p-4 fade-in">
          <Checklist items={w.items} dense />
        </div>
      )}
    </div>
  );
}

export function StudioShell({ id }: { id: string }) {
  const router = useRouter();
  const params = useStudioParams();
  const s = useStudio();
  const [confirmChars, setConfirmChars] = useState(false);
  const [busy, setBusy] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [banner, setBanner] = useState<VersionOut | null>(null);
  const [blackout, setBlackout] = useState(false);
  const [range, setRange] = useState<Range>("all");
  const [dataSel, setDataSel] = useState<{ kind: "node" | "edge"; id: string } | null>(null);
  const [fromLobby, setFromLobby] = useState(false);
  const { mini, toggle: toggleMini } = useCollapsed();

  useEffect(() => {
    void s.load(id);
    try {
      if (sessionStorage.getItem(IDEA_KEY)) { setFromLobby(true); sessionStorage.removeItem(IDEA_KEY); }
    } catch { /* 忽略 */ }
    setBlackout(false);
    return () => useStudio.getState().stopAll();
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const detail = s.detail;
  const stage = s.stage;
  const step: Step = detail ? allowedStep(params.step, stage, detail.last_step) : "characters";
  const published = !!detail?.current_version;
  const view = params.view === "data" && published ? "data" : "edit";
  const generating = s.isGenerating();
  const nodes = useMemo(() => Object.values(s.nodes), [s.nodes]);
  const visualJob = Object.values(s.activeJobs).some((j) => j.system === "visual");
  const needRedraw = stageAtLeast(stage, "storyline_confirmed")
    ? nodes.filter((n) => ["dirty", "none", "failed"].includes(n.image_status ?? "none")).length : 0;
  const confirmReport = useMemo(() => s.report("confirm"), [s.nodes, s.edges, s.characters]); // eslint-disable-line react-hooks/exhaustive-deps
  const unpublished = published && s.revision !== detail!.current_version!.draft_revision;

  // 记住上次停留的步骤
  const lastSaved = useRef<string | null>(null);
  useEffect(() => {
    if (!detail || lastSaved.current === step) return;
    lastSaved.current = step;
    if (detail.last_step !== step) stories.patch(id, { last_step: step }).catch(() => undefined);
  }, [step, detail, id]);

  // URL 里的 focus：打开时定位并选中
  const focused = useRef<string | null>(null);
  useEffect(() => {
    if (!s.loaded || !params.focus || focused.current === params.focus) return;
    const [kind, fid] = params.focus.split(":") as ["node" | "edge", string];
    if (!fid) return;
    const t = setTimeout(() => { focused.current = params.focus; focusOn(kind, fid); }, view === "data" ? 1200 : 700);
    return () => clearTimeout(t);
  }, [s.loaded, params.focus, view, nodes.length]);

  // 断线提示：顶部提示条"连接中断，正在重连"；恢复后先拉取最新内容
  const prevStream = useRef(s.streamState);
  useEffect(() => {
    if (s.streamState === "retrying" && prevStream.current !== "retrying") s.say("连接中断，正在重连", "warn");
    if (s.streamState === "open" && prevStream.current === "retrying") { void s.refresh(); s.say("已重新连接"); }
    prevStream.current = s.streamState;
  }, [s.streamState]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const off = () => useStudio.getState().say("连接中断，正在重连", "warn");
    const on = () => { const st = useStudio.getState(); void st.refresh(); st.say("已重新连接"); };
    window.addEventListener("offline", off);
    window.addEventListener("online", on);
    return () => { window.removeEventListener("offline", off); window.removeEventListener("online", on); };
  }, []);

  // 数据视图：所选版本的快照 + 统计，每 3 秒轮询（页面不可见时 TanStack Query 自动暂停）
  const versions = useQuery({ queryKey: ["versions", id], queryFn: () => publishApi.versions(id), enabled: published });
  const version = params.version ?? detail?.current_version?.id ?? null;
  const mapQ = useQuery({
    queryKey: ["map", id, version, range], queryFn: () => analytics.map(id, { version, range }),
    enabled: view === "data" && !!version, refetchInterval: 3000, refetchIntervalInBackground: false,
  });

  const go = (st: Step) => params.set({ step: st, view: null, focus: null });
  const preview = (from?: string) => {
    setBlackout(true);
    setTimeout(() => router.push(`/play/${id}?mode=preview${from ? `&from=node:${from}` : ""}`), 240);
  };

  async function doConfirmChars() {
    setBusy(true);
    try {
      await remember(id, useStudio.getState().detail?.settings, "storyline");
      const r = await charApi.confirm(id);
      setConfirmChars(false);
      await s.refresh(); // 先出现小锁标记
      setTimeout(() => {
        go("storyline"); // 整排卡片缩小，移到左上角（共享 layoutId）
        if (r.job) s.watchJob(r.job);
      }, 700);
    } catch (e) {
      s.say(friendly(e), "warn");
    } finally {
      setBusy(false);
    }
  }
  async function doConfirmStoryline() {
    setBusy(true);
    try {
      await remember(id, useStudio.getState().detail?.settings, "visual");
      const r = await graphApi.confirm(id, s.revision);
      await s.refresh();
      if (r.job) s.watchJob(r.job);
      go("visual");
    } catch (e) {
      s.say(friendly(e), "warn");
      await s.refresh();
    } finally {
      setBusy(false);
    }
  }
  async function doRedraw() {
    try {
      await remember(id, useStudio.getState().detail?.settings, "visual");
      const r = await render.all(id);
      if ("id" in r) s.watchJob(r);
      else s.say("没有需要重绘的节点");
    } catch (e) {
      s.say(friendly(e), "warn");
    }
  }

  const wait = useWaiting(); // hook 必须放在下面的提前 return 之前
  if (!s.loaded || s.storyId !== id)
    return (
      <div className="fixed inset-0 flex gap-4 p-4" style={{ background: "var(--frame)" }}>
        <div className="flex-1 overflow-hidden rounded-[28px] shimmer" />
      </div>
    );
  if (s.notFound)
    return (
      <EmptyState title="找不到这个故事" className="h-screen">
        <Link href="/" className="text-sm font-medium text-teal hover:text-t1">返回大厅</Link>
      </EmptyState>
    );

  const canPreview = nodes.length > 0 && !generating && stageAtLeast(stage, "storyline");
  const storylineDone = stageAtLeast(stage, "storyline_confirmed");
  // 画面生成中：发布按钮先不可用，旁边和提示里写清楚画到第几张、还要多久（发布要求所有画面都画好）
  const drawing = visualJob && wait.job?.system === "visual"
    ? `画面 ${wait.film ? `${wait.film.done} / ${wait.film.total}` : "生成中"}${wait.remaining ? ` · ${wait.remaining}` : ""}` : "";
  const showMapStep = step !== "characters";
  const showConfirm = view === "edit" && step === "storyline" && !storylineDone;
  const showRedraw = view === "edit" && step === "visual" && needRedraw > 0 && !visualJob;
  const status = `${published ? `V${detail!.current_version!.version_no}` : "DRAFT"} · ${generating ? "WRITING" : "SAVED"}`;
  const cover = detail?.current_version?.cover_url ?? nodes.find((n) => n.image_url)?.image_url ?? null;
  const ic = { size: 18, strokeWidth: 1.6 } as const;

  return (
    <div className="fixed inset-0 p-4 fade-in" style={{ background: "var(--frame)" }}>
      <div className="flex h-full rounded-[28px] border border-[var(--win-line)]" style={{ background: "var(--win)", boxShadow: "0 30px 80px var(--shadow)", overflow: "clip" }}>
        {/* —— 工坊侧栏（代替原来的顶栏）：故事卡片、创作步骤、视图、试玩 / 发布；可以收起成窄栏 —— */}
        <aside aria-label="工坊侧栏" className={clsx("relative z-30 flex shrink-0 flex-col gap-1 border-r border-[var(--win-line)] pb-4 pt-[22px] transition-[width] duration-mid ease-cine",
          mini ? "w-[76px] items-center" : "w-[280px] px-3.5")} style={{ background: "var(--side)" }}>
          <div className={clsx("flex pb-3.5", mini ? "flex-col items-center gap-2.5" : "items-center justify-between pl-3 pr-1")}>
            <Link href="/" aria-label="返回首页" className="flex shrink-0 items-center gap-2.5 text-t1 transition-opacity hover:opacity-80">
              <LogoMark size={26} />
              {!mini && <span className="text-lg font-semibold" style={{ letterSpacing: "-0.01em" }}>InPlay</span>}
            </Link>
            <button type="button" onClick={toggleMini} aria-label={mini ? "展开侧栏" : "收起侧栏"} title={mini ? "展开侧栏" : "收起侧栏"}
              className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-[10px] text-t3 transition-colors hover:bg-chip hover:text-t1">
              {mini ? <PanelLeftOpen {...ic} /> : <PanelLeftClose {...ic} />}
            </button>
          </div>
          {mini ? (
            <span title={`${s.brief?.title || detail?.story.title || ""} · ${status}`} className="mb-1 h-11 w-11 overflow-hidden rounded-[13px] bg-bg2" style={{ boxShadow: "0 0 0 2px var(--on), 0 4px 12px var(--shadow)" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {cover && <img src={cover} alt="" className="h-full w-full object-cover" />}
            </span>
          ) : (
            <div className="inset mb-2 flex flex-col gap-1.5 p-3.5">
              <TitleEdit />
              <motion.p initial={fromLobby ? { y: 120, opacity: 0, fontSize: "20px" } : false} animate={{ y: 0, opacity: 1, fontSize: "12px" }}
                transition={{ duration: 0.48, ease: [0.2, 0.8, 0.2, 1] }} className="m-0 line-clamp-2 text-xs leading-[1.5] text-t3" title={detail?.story.idea}>
                {detail?.story.idea}
              </motion.p>
              <span className="mt-1 flex flex-wrap items-center gap-1.5">
                <OfflineBadge />
                <span className="rounded-full bg-sunk px-2 py-0.5 text-[11px] font-medium text-t2">{status}</span>
              </span>
            </div>
          )}
          {!mini && <span className="px-3 pb-1.5 pt-2 text-xs text-t3">创作步骤</span>}
          {mini && <span aria-hidden className="my-2 h-px w-7 bg-line" />}
          <Stepper current={step} max={maxStep(stage)} onPick={go} badge={step !== "visual" ? needRedraw : 0} mini={mini} />
          {!mini && (
            <div className="flex flex-col gap-1.5 px-3 pt-3">
              <span className="text-xs text-t3">这一步用的接口</span>
              {step === "characters" && (<><ApiSelect step="characters" label="角色" /><ApiSelect step="treatment" label="文字版" /><ApiSelect step="storyline" label="故事线" /></>)}
              {step === "storyline" && (<><ApiSelect step="storyline" label="故事线" /><ApiSelect step="visual" label="画面" /></>)}
              {(step === "visual" || step === "publish") && <ApiSelect step="visual" label="画面" />}
            </div>
          )}
          {!mini && <span className="px-3 pb-1.5 pt-3.5 text-xs text-t3">视图</span>}
          {mini && <span aria-hidden className="my-2 h-px w-7 bg-line" />}
          <div className={mini ? "" : "px-3"}>
            <ViewToggle mini={mini} view={view} dataEnabled={published} onChange={(v) => params.set({ view: v === "data" ? "data" : null, focus: null })} />
          </div>
          {unpublished && !mini && <div className="px-3 pt-3"><UnpublishedBadge /></div>}

          <div className={clsx("mt-auto flex flex-col gap-2", mini ? "items-center" : "px-1")}>
            {drawing && !mini && <span className="num px-2 text-xs text-t3">{drawing}</span>}
            {showConfirm && (
              <span title={generating ? "故事线成形后就可以确认" : !confirmReport.ok ? "没有结构错误、每个节点的内容都写好后才能确认" : mini ? "确认故事线" : undefined}>
                <Button size="sm" variant="solid" busy={busy} disabled={generating || !confirmReport.ok || !nodes.length} onClick={doConfirmStoryline}
                  className={mini ? "!h-10 !w-12 !px-0" : "w-full"} aria-label="确认故事线">
                  {mini ? <Check {...ic} /> : <span className="text-sm">确认故事线</span>}
                </Button>
              </span>
            )}
            {showRedraw && (
              <Button size="sm" variant="primary" onClick={doRedraw} className={mini ? "!h-10 !w-12 !px-0" : "w-full"} aria-label={`重绘 ${needRedraw} 个节点`} title={mini ? `重绘 ${needRedraw} 个节点` : undefined}>
                {mini ? <RefreshCw {...ic} /> : `重绘 ${needRedraw} 个节点`}
              </Button>
            )}
            <div className={clsx("flex gap-2", mini && "flex-col")}>
              <span className={mini ? "" : "flex-1"} title={!canPreview ? "故事线成形后就可以试玩" : mini ? "试玩" : undefined}>
                <Button size="sm" variant="ghost" disabled={!canPreview} onClick={() => preview()} aria-label="试玩" className={mini ? "!h-10 !w-12 !px-0" : "w-full"}>
                  {mini ? <Play {...ic} /> : "试玩"}
                </Button>
              </span>
              <span className={mini ? "" : "flex-1"} title={!storylineDone ? "确认故事线、画面生成后就可以发布" : drawing ? `${drawing}，画完后就可以发布` : mini ? "发布" : undefined}>
                <Button size="sm" variant={step === "publish" || !showConfirm ? "solid" : "primary"} disabled={!storylineDone || generating || !!drawing} aria-label="发布"
                  className={mini ? "!h-10 !w-12 !px-0" : "w-full"}
                  onClick={() => { if (step !== "publish") go("publish"); setPublishOpen(true); }}>{mini ? <Upload {...ic} /> : "发布"}</Button>
              </span>
            </div>
            <div className={clsx("flex items-center gap-2", mini ? "flex-col" : "justify-between")}>
              <ThemeToggle size={mini ? 40 : 36} />
              <VisibilityMenu />
            </div>
          </div>
        </aside>

        {/* —— 画布：右侧大圆角面板 —— */}
        <main className="relative m-[18px] flex-1 overflow-hidden rounded-[22px] border border-[var(--glass-line)]" style={{ boxShadow: "0 10px 30px var(--shadow)" }}>
          <div className="pointer-events-none absolute inset-x-0 top-4 z-40 flex justify-center"><div className="pointer-events-auto"><ProgressLine /></div></div>
          <LayoutGroup>
            {view === "edit" && step === "characters" && <CharacterStage onConfirm={() => setConfirmChars(true)} />}
            {view === "edit" && showMapStep && (
              <ReactFlowProvider>
                <StoryMap readOnly={generating} visual={step === "visual" || step === "publish"} onPreview={(nid) => preview(nid)} />
                <CharacterStrip />
                {/* 等待：地图还空着时片场面板放在中央；场景开始出现后缩成右上角的小卡片，不挡地图、小地图和校验条 */}
                {generating && !nodes.length && (
                  <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center"><WaitingStage /></div>
                )}
                {(generating || visualJob) && nodes.length > 0 && (
                  <div className="pointer-events-none absolute right-6 top-6 z-30"><WaitingStage compact /></div>
                )}
              </ReactFlowProvider>
            )}
            {view === "data" && (
              <ReactFlowProvider>
                <DataMap data={mapQ.data} selection={dataSel} onSelect={setDataSel} />
                <div className="glass absolute left-5 top-5 z-10 flex items-center gap-4 !rounded-2xl px-4 py-2 text-sm">
                  <span className="text-xs text-t3">版本</span>
                  <Dropdown ariaLabel="版本" value={version ?? ""} onChange={(v) => params.set({ version: v })}
                    options={(versions.data ?? []).map((v) => ({ value: v.id, label: `v${v.version_no}${v.is_current ? "（当前）" : ""}` }))} />
                  <span className="text-xs text-t3">时间</span>
                  <Dropdown ariaLabel="时间范围" value={range} onChange={setRange} options={RANGES} />
                  <Link href={`/dashboard/${id}${version ? `?version=${version}` : ""}`} className="text-xs font-medium text-teal hover:text-t1">在数据看板中查看</Link>
                </div>
                {mapQ.data && mapQ.data.plays === 0 && (
                  <div className="pointer-events-none absolute inset-x-0 top-20 z-10 text-center text-sm text-t2">还没有人走进这个故事</div>
                )}
              </ReactFlowProvider>
            )}
          </LayoutGroup>
          {view === "edit" && showMapStep && nodes.length > 0 && <ValidationBar mode={generating ? "full" : "confirm"} generating={generating} />}
        </main>
      </div>

      {/* —— 浮层 —— */}
      {view === "edit" && (
        <>
          <BriefDrawer />
          <CharacterDrawer />
          <NodeDrawer visual={step === "visual" || step === "publish"} onPreview={(nid) => preview(nid)} />
          <EdgeDrawer />
        </>
      )}
      {view === "data" && <DataPanel storyId={id} data={mapQ.data} selection={dataSel} onClose={() => setDataSel(null)} versionId={params.version} />}
      <ConfirmDialog open={confirmChars} onClose={() => setConfirmChars(false)} title="确认角色"
        message="角色确认后将不能再修改。确认后会按文字版故事和故事线参数自动生成故事线（在后台进行，可以随时离开这个页面）。" confirmText="确认角色" busy={busy} onConfirm={doConfirmChars} />
      <PublishModal open={publishOpen} onClose={() => setPublishOpen(false)} onPublished={(v) => { setPublishOpen(false); setBanner(v); void versions.refetch(); }} />
      {banner && <PublishedBanner storyId={id} version={banner} onClose={() => setBanner(null)}
        onData={() => params.set({ view: "data", version: null })} />}
      <TopToast toast={s.toast} />
      <div className={clsx("blackout", blackout ? "opacity-100" : "opacity-0")} style={{ transitionDuration: "240ms" }} />
    </div>
  );
}
