"use client";
// 故事工坊整体布局（界面设计 6.1）：顶栏（返回、标题、想法、步骤条、视图切换、试玩、发布、⋯）+ 全屏画布 + 抽屉 + 校验条
import { useQuery } from "@tanstack/react-query";
import { ReactFlowProvider } from "@xyflow/react";
import clsx from "clsx";
import { LayoutGroup, motion } from "framer-motion";
import { ChevronDown } from "lucide-react";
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
      className="underline-input h-8 w-[320px] font-serif text-lg" aria-label="故事标题" />;
  return (
    <button onClick={() => s.brief && setEditing(true)} title="点击修改标题" className="block max-w-full truncate xl:max-w-[360px] font-serif text-base leading-tight text-t1 transition-colors hover:text-goldtext"
      style={{ fontWeight: 700, letterSpacing: "0.06em" }}>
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
      <div className="flex h-8 items-center gap-3 whitespace-nowrap border border-line bg-bg1 px-4 text-[13px] fade-in"
        style={{ boxShadow: "0 10px 30px var(--shadow)" }}>
        <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-gold" />
        <span key={label} className="font-serif text-t1 fade-in" style={{ letterSpacing: "0.06em" }}>{label}</span>
        {(counts.length > 0 || w.film) && sep}
        {counts.length > 0 && <span className="num text-xs text-goldtext">{counts.join(" · ")}</span>}
        {w.film && <FilmStrip small done={w.film.done} total={w.film.total} />}
        {sep}
        <span className="num text-xs text-t3">已用 {elapsed(main.created_at, w.now)}{w.remaining && <> · <span className="text-t1">{remainingText(w.remaining)}</span></>}</span>
        {w.items.length > 0 && (
          <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}
            className="flex items-center gap-1 text-xs text-t3 transition-colors hover:text-t1" style={{ letterSpacing: "0.1em" }}>
            清单<ChevronDown size={12} className={clsx("transition-transform", open && "rotate-180")} />
          </button>
        )}
        {cancellable && (
          <button type="button" onClick={() => void cancel()} className="text-xs text-t3 underline-offset-2 hover:text-bad hover:underline">取消</button>
        )}
      </div>
      {open && w.items.length > 0 && (
        <div className="absolute left-1/2 top-10 w-[300px] -translate-x-1/2 border border-line2 bg-bg1 p-4 fade-in" style={{ boxShadow: "0 18px 50px var(--shadow)" }}>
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
      <div className="flex h-screen flex-col">
        <div className="flex h-16 items-center gap-6 border-b border-line px-6"><Skeleton className="h-6 w-48" /><Skeleton className="h-4 w-80" /></div>
        <div className="flex-1 contour shimmer" />
      </div>
    );
  if (s.notFound)
    return (
      <EmptyState title="找不到这个故事" className="h-screen">
        <Link href="/" className="text-sm text-goldtext hover:text-goldhi">返回大厅</Link>
      </EmptyState>
    );

  const canPreview = nodes.length > 0 && !generating && stageAtLeast(stage, "storyline");
  const storylineDone = stageAtLeast(stage, "storyline_confirmed");
  // 画面生成中：发布按钮先不可用，旁边和提示里写清楚画到第几张、还要多久（发布要求所有画面都画好）
  const drawing = visualJob && wait.job?.system === "visual"
    ? `画面 ${wait.film ? `${wait.film.done} / ${wait.film.total}` : "生成中"}${wait.remaining ? ` · ${wait.remaining}` : ""}` : "";
  const showMapStep = step !== "characters";

  return (
    <div className="fixed inset-0 flex flex-col bg-bg0 fade-in">
      {/* —— 顶栏 —— */}
      {/* 三栏网格：中间步骤条始终居中，两边窄屏时收缩（标题截断、简介和场记隐藏），不会挤压步骤条 */}
      <header className="relative z-30 grid h-16 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-6 border-b border-line bg-bg0 px-6">
        <div className="flex min-w-0 items-center gap-4">
          <Link href="/" aria-label="返回首页" className="flex shrink-0 items-center gap-2 text-t1 transition-opacity hover:opacity-80">
            <LogoMark size={20} />
            <span className="font-logo text-[19px]" style={{ fontWeight: 700, letterSpacing: "0.06em" }}>InPlay</span>
          </Link>
          <span aria-hidden className="h-[18px] w-px shrink-0 bg-line2" />
          <div className="min-w-0 overflow-hidden">
            <TitleEdit />
            <motion.p initial={fromLobby ? { y: 120, opacity: 0, fontSize: "20px" } : false} animate={{ y: 0, opacity: 1, fontSize: "11px" }}
              transition={{ duration: 0.48, ease: [0.2, 0.8, 0.2, 1] }} className="hidden max-w-[360px] truncate font-serif text-[11px] leading-tight text-t3 xl:block" title={detail?.story.idea}>
              {detail?.story.idea}
            </motion.p>
          </div>
          <OfflineBadge />
          <span className="hidden shrink-0 font-mono text-[10px] text-t3 min-[1400px]:inline" style={{ letterSpacing: "0.16em" }}>
            {published ? `V${detail!.current_version!.version_no}` : "DRAFT"} · {generating ? "WRITING" : "SAVED"}
          </span>
        </div>
        <div className="flex flex-col items-center">
          <Stepper current={step} max={maxStep(stage)} onPick={go} badge={step !== "visual" ? needRedraw : 0} />
          <div className="absolute top-[76px] z-40"><ProgressLine /></div>
        </div>
        <div className="flex min-w-0 items-center justify-end gap-2.5">
          {unpublished && <UnpublishedBadge />}
          <ViewToggle view={view} dataEnabled={published} onChange={(v) => params.set({ view: v === "data" ? "data" : null, focus: null })} />
          <ThemeToggle size={38} />
          <span title={!canPreview ? "故事线成形后就可以试玩" : undefined}>
            <Button size="sm" variant="ghost" disabled={!canPreview} onClick={() => preview()}>试玩</Button>
          </span>
          {view === "edit" && step === "storyline" && !storylineDone && (
            <span title={generating ? "故事线成形后就可以确认" : !confirmReport.ok ? "没有结构错误、每个节点的内容都写好后才能确认" : undefined}>
              <Button size="sm" variant="solid" busy={busy} disabled={generating || !confirmReport.ok || !nodes.length} onClick={doConfirmStoryline}>
                <span className="text-sm">确认故事线</span>
              </Button>
            </span>
          )}
          {view === "edit" && step === "visual" && needRedraw > 0 && !visualJob && (
            <Button size="sm" variant="primary" onClick={doRedraw}>重绘 {needRedraw} 个节点</Button>
          )}
          {drawing && <span className="num hidden whitespace-nowrap text-xs text-t3 min-[1360px]:inline">{drawing}</span>}
          <span title={!storylineDone ? "确认故事线、画面生成后就可以发布" : drawing ? `${drawing}，画完后就可以发布` : undefined}>
            <Button size="sm" variant={step === "publish" ? "solid" : "primary"} disabled={!storylineDone || generating || !!drawing}
              onClick={() => { if (step !== "publish") go("publish"); setPublishOpen(true); }}>发布</Button>
          </span>
          <VisibilityMenu />
        </div>
      </header>

      {/* —— 画布 —— */}
      <main className="relative flex-1 overflow-hidden">
        <LayoutGroup>
          {view === "edit" && step === "characters" && <CharacterStage onConfirm={() => setConfirmChars(true)} />}
          {view === "edit" && showMapStep && (
            <ReactFlowProvider>
              <StoryMap readOnly={generating} visual={step === "visual" || step === "publish"} onPreview={(nid) => preview(nid)} />
              <CharacterStrip />
              {/* 等待（设计稿 B）：地图还空着时片场面板放在中央；场景开始出现后缩成右上角的小卡片，不挡地图、小地图和校验条 */}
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
              <div className="absolute left-6 top-5 z-10 flex items-center gap-6 border border-line bg-bg1 px-4 py-2 text-sm">
                <span className="tag">版本</span>
                <Dropdown ariaLabel="版本" value={version ?? ""} onChange={(v) => params.set({ version: v })}
                  options={(versions.data ?? []).map((v) => ({ value: v.id, label: `v${v.version_no}${v.is_current ? "（当前）" : ""}` }))} />
                <span className="tag">时间</span>
                <Dropdown ariaLabel="时间范围" value={range} onChange={setRange} options={RANGES} />
                <Link href={`/dashboard/${id}${version ? `?version=${version}` : ""}`} className="text-xs text-goldtext hover:text-goldhi">在数据看板中查看</Link>
              </div>
              {mapQ.data && mapQ.data.plays === 0 && (
                <div className="pointer-events-none absolute inset-x-0 top-20 z-10 text-center text-sm text-t2">还没有人走进这个故事</div>
              )}
            </ReactFlowProvider>
          )}
        </LayoutGroup>
        {view === "edit" && showMapStep && nodes.length > 0 && <ValidationBar mode={generating ? "full" : "confirm"} generating={generating} />}
      </main>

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
