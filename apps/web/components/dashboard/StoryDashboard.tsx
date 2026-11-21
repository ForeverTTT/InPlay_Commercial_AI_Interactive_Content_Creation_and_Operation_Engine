"use client";
// 数据看板：单个作品（界面设计 8.2）。作品横幅 → 分页 → 片尾字幕式数字行 → 故事流向 → 结局图鉴 → 值得注意 → 趋势。
// 筛选：版本（默认当前版本；"全部版本合计"只在概览里）、时间范围；每 3 秒轮询，页面不可见时暂停
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Photo } from "@/components/ui/Brand";
import { EmptyState, Skeleton } from "@/components/ui/Decor";
import { Dropdown } from "@/components/ui/Misc";
import { analytics, ApiError, publish, stories } from "@/lib/api";
import { dataColor, duration, int, pct, seconds } from "@/lib/format";
import type { EdgeRow, MapData, NodeRow, Range, Summary } from "@/lib/types";
import { StoryFlow, TrendLine } from "./Charts";
import { DataTable, Delta, InlineBar, Ledger, NoPlays } from "./Parts";
import { TrainingReport } from "./TrainingReport";

type Tab = "overview" | "edges" | "nodes" | "training" | "paths" | "compare";
const RANGES: { value: Range; label: string; long: string }[] = [
  { value: "today", label: "今天", long: "今天" }, { value: "7d", label: "7 天", long: "上一个 7 天" },
  { value: "30d", label: "30 天", long: "上一个 30 天" }, { value: "all", label: "全部", long: "" },
];
const POLL = { refetchInterval: 3000, refetchIntervalInBackground: false } as const;
/** 趋势图跟随时间筛选；"今天"只有一个点，改为显示近 7 天 */
const trendRange = (r: Range): Range => (r === "today" ? "7d" : r);
const ZH_COUNT: Record<number, string> = { 2: "两", 3: "三", 4: "四" };
const VIS: Record<string, string> = { public: "公开到社区", unlisted: "不公开（只能通过链接）", delisted: "已下架" };

function EdgeTrend({ storyId, edgeId, version, range }: { storyId: string; edgeId: string; version: string | null; range: Range }) {
  const q = useQuery({ queryKey: ["edgeTrend", storyId, edgeId, version, range], queryFn: () => analytics.edgeTrend(storyId, edgeId, { version, range: trendRange(range) }) });
  if (!q.data) return <Skeleton className="h-[160px]" />;
  return <TrendLine days={q.data.days} height={160} single="choices" />;
}

function Section({ kicker, title, aside, children, className }: { kicker: string; title: string; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={clsx("border-b border-line pb-[52px] pt-16", className)}>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-3">
          <span className="kicker">{kicker}</span>
          <h2 className="m-0 font-serif text-[30px] text-t1" style={{ fontWeight: 900, letterSpacing: "0.06em" }}>{title}</h2>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function StoryDashboard({ storyId }: { storyId: string }) {
  const router = useRouter();
  const sp = useSearchParams();
  const tab = (sp.get("tab") as Tab) || "overview";
  const range = (sp.get("range") as Range) || "7d";
  const versionParam = sp.get("version");
  const focus = sp.get("focus");
  const set = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) (v === null ? p.delete(k) : p.set(k, v));
    router.replace(`/dashboard/${storyId}?${p.toString()}`, { scroll: false });
  };

  const detail = useQuery({ queryKey: ["story", storyId], queryFn: () => stories.get(storyId), retry: false });
  const versions = useQuery({ queryKey: ["versions", storyId], queryFn: () => publish.versions(storyId), enabled: !!detail.data?.current_version });
  const version = tab !== "overview" && versionParam === "all" ? null : versionParam;
  const f = { version, range };
  const mapVersion = version === "all" ? null : version;
  const enabled = !!detail.data?.current_version;
  const summary = useQuery({ queryKey: ["summary", storyId, f], queryFn: () => analytics.summary(storyId, f), enabled: enabled && tab === "overview", ...POLL });
  const trend = useQuery({ queryKey: ["trend", storyId, f], queryFn: () => analytics.trend(storyId, { version, range: trendRange(range) }), enabled: enabled && tab === "overview", ...POLL });
  const edges = useQuery({ queryKey: ["edges", storyId, mapVersion, range], queryFn: () => analytics.edges(storyId, { version: mapVersion, range }), enabled: enabled && (tab === "edges" || tab === "overview"), ...POLL });
  const nodes = useQuery({ queryKey: ["nodes", storyId, mapVersion, range], queryFn: () => analytics.nodes(storyId, { version: mapVersion, range }), enabled: enabled && (tab === "nodes" || tab === "overview"), ...POLL });
  const map = useQuery({ queryKey: ["map", storyId, mapVersion, range], queryFn: () => analytics.map(storyId, { version: mapVersion, range }), enabled, ...POLL });

  const [hl, setHl] = useState<{ kind: "node" | "edge"; id: string } | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [fromNode, setFromNode] = useState<string>("__all__");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!focus) return;
    const [kind, id] = focus.split(":") as ["node" | "edge", string];
    if (id) { setHl({ kind, id }); if (kind === "edge") setExpanded(id); }
  }, [focus]);

  const edgeRows = useMemo(() => (edges.data ?? []).filter((e) => fromNode === "__all__" || e.from_node === fromNode), [edges.data, fromNode]);
  const fromOptions = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of edges.data ?? []) m.set(e.from_node, e.from_title ?? e.from_node);
    return [{ value: "__all__", label: "全部起点" }, ...[...m.entries()].map(([value, label]) => ({ value, label }))];
  }, [edges.data]);

  if (detail.isError) {
    const nf = detail.error instanceof ApiError && detail.error.status === 404;
    return <EmptyState title={nf ? "找不到这个故事" : "连接不太顺畅，再试一次"} className="py-32"><Link href="/dashboard" className="text-sm text-goldtext">返回数据看板</Link></EmptyState>;
  }
  if (!detail.data) return <div className="px-16 pt-10"><Skeleton className="h-[320px]" /></div>;
  const d = detail.data;
  if (!d.current_version)
    return (
      <EmptyState title="这个故事还没有发布" className="py-32">
        <Link href={`/studio/${storyId}`} className="text-sm text-goldtext hover:text-goldhi">回到故事工坊</Link>
      </EmptyState>
    );

  const cv = d.current_version;
  const title = d.brief?.title ?? d.story.title ?? "";
  const s = summary.data;
  const g = map.data?.graph as any;
  const sceneCount = g?.nodes?.length ?? 0;
  const endingCount = g?.nodes?.filter((n: any) => n.is_ending && !n.is_gameover).length ?? 0;
  const hasKnowledge = !!g?.knowledge;
  const noPlays = map.data && map.data.plays === 0 && (tab !== "overview" || (s && s.plays === 0 && s.playing === 0));
  const vOpts = [
    ...(versions.data ?? []).map((v) => ({ value: v.id, label: `v${v.version_no}${v.is_current ? "（当前）" : ""}` })),
    ...(tab === "overview" ? [{ value: "all", label: "全部版本合计" }] : []),
  ];
  const delta = (a?: number | null, b?: number | null) => (a === null || a === undefined || !b ? null : (a - b) / b);
  const rangeLong = RANGES.find((r) => r.value === range)?.long;
  const share = async () => {
    const link = `${window.location.origin}/play/${storyId}?src=link`;
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { window.prompt("复制分享链接", link); }
  };
  const toMap = (kind: "node" | "edge", id: string) => router.push(`/studio/${storyId}?view=data&focus=${kind}:${id}`);

  return (
    <div>
      {/* —— 作品横幅 —— */}
      <header className="relative h-[320px] overflow-hidden border-b border-line">
        <div className="absolute bottom-0 left-[42%] right-0 top-0"
          style={{ maskImage: "linear-gradient(to right, transparent, #000 28%)", WebkitMaskImage: "linear-gradient(to right, transparent, #000 28%)" }}>
          <Photo src={cv.cover_url} className="absolute inset-0" position="50% 28%" />
        </div>
        <div aria-hidden className="absolute inset-0" style={{ background: "linear-gradient(to right, rgb(var(--scrim-rgb)) 0%, rgb(var(--scrim-rgb)) 40%, rgba(var(--scrim-rgb),0.6) 58%, rgba(var(--scrim-rgb),0.15) 100%)" }} />
        <div aria-hidden className="absolute inset-0" style={{ background: "linear-gradient(to bottom, rgba(var(--scrim-rgb),0) 40%, rgba(var(--scrim-rgb),0.92) 100%)" }} />
        <span className="slate absolute right-16 top-6">REEL {String(cv.version_no).padStart(2, "0")} · V{cv.version_no} · {range === "all" ? "ALL TIME" : range === "today" ? "TODAY" : `${range.replace("d", "")} DAYS`}</span>
        <div className="absolute bottom-11 left-16 right-16 flex flex-wrap items-end justify-between gap-8">
          <div className="flex min-w-0 flex-col gap-3.5">
            <p className="m-0 font-display text-[11px] text-t3" style={{ fontWeight: 600, letterSpacing: "0.4em" }}>
              <Link href="/dashboard" className="hover:text-t1">ANALYTICS</Link> <span aria-hidden>/</span> <Link href="/dashboard" className="hover:text-t1">全部作品</Link> <span aria-hidden>/</span> <span className="text-goldtext">本作</span>
            </p>
            <h1 className="m-0 truncate font-serif text-[58px] text-t1" style={{ fontWeight: 900, letterSpacing: "0.05em" }}>{title}</h1>
            <p className="m-0 flex flex-wrap gap-x-[22px] gap-y-2 font-mono text-xs text-t3" style={{ letterSpacing: "0.1em" }}>
              <span>第 {cv.version_no} 版 · {VIS[d.visibility] ?? ""}</span>
              <span>{cv.published_at.slice(0, 10)} 发布</span>
              {sceneCount > 0 && <span>{sceneCount} 个场景 · {endingCount} 个结局</span>}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div role="group" aria-label="时间范围" className="glass-flat flex overflow-hidden">
              {RANGES.map((r, i) => (
                <button key={r.value} type="button" aria-pressed={range === r.value} onClick={() => set({ range: r.value })}
                  className={clsx("h-[42px] px-3.5 font-mono text-xs transition-colors", i > 0 && "border-l border-line", range === r.value ? "text-t1" : "text-t3 hover:text-t1")}
                  style={range === r.value ? { boxShadow: "inset 0 -2px 0 var(--gold)" } : undefined}>
                  {r.label}
                </button>
              ))}
            </div>
            <Dropdown variant="glass" prefix="版本" ariaLabel="版本" value={versionParam ?? cv.id}
              onChange={(v) => set({ version: v === cv.id ? null : v })} options={vOpts} />
            <Link href={`/studio/${storyId}`} className="btn-glass h-11 px-[18px] text-[13px] !tracking-normal">在工坊打开</Link>
            <button type="button" onClick={share} className="btn-gold h-11 px-5 !gap-2 text-[13px] !font-sans" style={{ fontWeight: 500, letterSpacing: "0.12em" }}>
              {copied ? "已复制" : "复制分享链接"}
            </button>
          </div>
        </div>
      </header>

      {/* —— 分页 —— */}
      <div className="flex items-center justify-between gap-6 border-b border-line px-16">
        <div role="tablist" aria-label="分页" className="flex gap-10">
          {([["overview", "概览"], ["edges", "选择流量"], ["nodes", "场景"], ...(hasKnowledge ? [["training", "培训报告"]] : []),
            ["paths", "路线 · 下一期"], ["compare", "版本对比 · 下一期"]] as [Tab, string][]).map(([v, label]) => {
            const disabled = v === "paths" || v === "compare";
            const on = tab === v;
            return (
              <button key={v} type="button" role="tab" aria-selected={on} aria-disabled={disabled} disabled={disabled}
                onClick={() => { set({ tab: v === "overview" ? null : v, focus: null }); setHl(null); setExpanded(null); }}
                className={clsx("relative h-[58px] text-sm transition-colors", on ? "text-t1" : disabled ? "text-t4" : "text-t3 hover:text-t1")}
                style={{ letterSpacing: "0.2em", fontWeight: 400 }}>
                {label}
                {on && <span aria-hidden className="absolute inset-x-0 -bottom-px h-px bg-gold" />}
              </button>
            );
          })}
        </div>
      </div>

      <main className="px-16 pb-24">
        {tab === "training" ? <TrainingReport storyId={storyId} title={title} version={mapVersion} range={range} map={map.data} /> : noPlays ? <div className="py-20"><NoPlays storyId={storyId} /></div> : (
          <>
            {tab === "overview" && (
              !s || !map.data ? <Skeleton className="mt-10 h-40" /> : (
                <>
                  <section aria-label="关键数字" className="grid border-b border-line" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
                    <Ledger first label="PLAYS · 游玩" value={int(s.plays)}
                      sub={<><Delta v={delta(s.plays, s.prev_plays)} />{rangeLong ? `比${rangeLong} · ` : ""}进行中 {s.playing} 局</>} />
                    <Ledger label="COMPLETION · 完成率" value={s.completion_rate === null ? "—" : Math.round(s.completion_rate * 100)} unit={s.completion_rate === null ? undefined : "%"}
                      sub={<><Delta v={delta(s.completion_rate, s.prev_completion_rate)} />只算已经结束的局</>} />
                    <Ledger label="RUNTIME · 平均时长" value={duration(s.avg_duration_ms)}
                      sub={s.avg_nodes === null ? "—" : `每局经过 ${s.avg_nodes.toFixed(1)} 个场景`} />
                    <Ledger label="AUDIENCE · 玩家" value={int(s.players)} sub={<Sources s={s} />} />
                    <Ledger label="WALKOUTS · 中途离开" value={s.drop_rate === null ? "—" : Math.round(s.drop_rate * 100)} unit={s.drop_rate === null ? undefined : "%"}
                      sub={<WorstNode rows={nodes.data} />} />
                  </section>

                  <Section kicker="THE STORY FLOW" title="故事流向"
                    aside={
                      <div className="flex items-center gap-3 font-mono text-[11px] text-t3" style={{ letterSpacing: "0.1em" }}>
                        <span>LOW</span>
                        <span aria-hidden className="flex h-1 w-40">{[0, 1, 2, 3].map((i) => <span key={i} className="flex-1" style={{ background: `var(--data-${i})` }} />)}</span>
                        <span>HIGH</span>
                      </div>
                    }>
                    <p className="-mt-5 mb-8 text-sm text-t3">线越粗，走这条选择的玩家越多；颜色是它在同一个分岔点里被选中的占比。点一条线，在工坊的地图上打开。</p>
                    <StoryFlow data={map.data} onEdge={(id) => toMap("edge", id)} onNode={(id) => toMap("node", id)} />
                  </Section>

                  <Endings summary={s} map={map.data} />
                  <Notes storyId={storyId} edges={edges.data} nodes={nodes.data} map={map.data} />

                  <Section kicker={range === "all" ? "ALL TIME" : `THE LAST ${range === "today" ? 7 : range.replace("d", "")} DAYS`}
                    title={range === "all" ? "全部时间" : `近 ${range === "today" ? 7 : range.replace("d", "")} 天`} className="border-b-0"
                    aside={
                      <div className="flex gap-6 font-mono text-[11px] text-t3" style={{ letterSpacing: "0.08em" }}>
                        <span className="flex items-center gap-2"><span aria-hidden className="h-0.5 w-[18px] bg-teal" />每天游玩</span>
                        <span className="flex items-center gap-2"><span aria-hidden className="w-[18px] border-t border-dashed border-gold" />完成率</span>
                      </div>
                    }>
                    {trend.data ? <TrendLine days={trend.data.days} /> : <Skeleton className="h-[220px]" />}
                  </Section>
                </>
              )
            )}

            {tab === "edges" && (
              <div className="space-y-8 pt-10">
                {map.data && <StoryFlow compact data={map.data} highlight={hl} onEdge={(id) => { setHl({ kind: "edge", id }); setExpanded(id); }} />}
                <div className="flex items-center gap-4 text-sm">
                  <span className="tag">起点</span>
                  <Dropdown ariaLabel="按起点筛选" value={fromNode} onChange={setFromNode} options={fromOptions} className="min-w-[180px]" />
                  <span className="ml-auto font-mono text-[11px] text-t3">点击表头排序 · 点击一行展开每日趋势</span>
                </div>
                {!edges.data ? <Skeleton className="h-64" /> : (
                  <DataTable<EdgeRow> rows={edgeRows} rowKey={(e) => e.edge_id} initialSort={{ key: "choices", dir: -1 }}
                    onHover={(e) => setHl(e ? { kind: "edge", id: e.edge_id } : null)}
                    onClick={(e) => { setHl({ kind: "edge", id: e.edge_id }); setExpanded((x) => (x === e.edge_id ? null : e.edge_id)); }}
                    expanded={expanded}
                    renderExpanded={(e) => <EdgeTrend storyId={storyId} edgeId={e.edge_id} version={mapVersion} range={range} />}
                    cols={[
                      { key: "path", label: "起点 → 选项 → 终点", width: "30%", sort: (e) => e.from_title ?? "", render: (e) => (
                        <span className="text-t2"><span className="font-serif text-t1" style={{ fontWeight: 600 }}>{e.from_title}</span> → <span className="text-goldtext">{e.label}</span> → {e.to_title}</span>
                      ) },
                      { key: "choices", label: "选择次数", align: "right", sort: (e) => e.choices, render: (e) => int(e.choices) },
                      { key: "share", label: "起点内占比", align: "right", width: "13%", sort: (e) => e.share_in_node, render: (e) => <>{pct(e.share_in_node)}<InlineBar v={e.share_in_node} /></> },
                      { key: "global", label: "全局占比", align: "right", sort: (e) => e.share_global, render: (e) => pct(e.share_global) },
                      { key: "players", label: "人数", align: "right", sort: (e) => e.players, render: (e) => int(e.players) },
                      { key: "dwell", label: "停留中位数", align: "right", sort: (e) => e.dwell_median_ms, render: (e) => seconds(e.dwell_median_ms) },
                      { key: "after", label: "之后完成率", align: "right", sort: (e) => e.completion_after, render: (e) => pct(e.completion_after) },
                      { key: "drops", label: "之后流失", align: "right", sort: (e) => e.drops_after, render: (e) => <span className={e.drops_after ? "text-bad" : ""}>{int(e.drops_after)}</span> },
                    ]} />
                )}
              </div>
            )}

            {tab === "nodes" && (
              <div className="space-y-8 pt-10">
                {map.data && <StoryFlow compact data={map.data} highlight={hl} onNode={(id) => setHl({ kind: "node", id })} />}
                {!nodes.data ? <Skeleton className="h-64" /> : (
                  <DataTable<NodeRow> rows={nodes.data} rowKey={(n) => n.node_id} initialSort={{ key: "reaches", dir: -1 }}
                    onHover={(n) => setHl(n ? { kind: "node", id: n.node_id } : null)} onClick={(n) => setHl({ kind: "node", id: n.node_id })}
                    cols={[
                      { key: "title", label: "场景", width: "26%", sort: (n) => n.title, render: (n) => (
                        <span className="flex items-center gap-2"><span className="font-serif text-t1" style={{ fontWeight: 600 }}>{n.title}</span>{n.is_ending && <span className="font-mono text-[10px] text-t3">ENDING</span>}</span>
                      ) },
                      { key: "reaches", label: "到达次数", align: "right", sort: (n) => n.reaches, render: (n) => int(n.reaches) },
                      { key: "players", label: "到达人数", align: "right", sort: (n) => n.players, render: (n) => int(n.players) },
                      { key: "rate", label: "到达率", align: "right", sort: (n) => n.reach_rate, render: (n) => <>{pct(n.reach_rate)}<InlineBar v={n.reach_rate} /></> },
                      { key: "dwell", label: "停留中位数", align: "right", sort: (n) => n.dwell_median_ms, render: (n) => seconds(n.dwell_median_ms) },
                      { key: "drops", label: "流失人数", align: "right", sort: (n) => n.drops, render: (n) => int(n.drops) },
                      { key: "droprate", label: "流失率", align: "right", sort: (n) => n.drop_rate, render: (n) => (
                        <span className={(n.drop_rate ?? 0) >= 0.2 ? "text-bad" : ""}>{pct(n.drop_rate)}</span>
                      ) },
                      { key: "out", label: "选项数", align: "right", sort: (n) => n.out_degree, render: (n) => int(n.out_degree) },
                    ]} />
                )}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

function Sources({ s }: { s: Summary }) {
  const total = s.sources.community + s.sources.link + s.sources.direct;
  if (!total) return <>—</>;
  const p = (v: number) => `${Math.round((v / total) * 100)}%`;
  return <span className="whitespace-nowrap" style={{ letterSpacing: "0.02em" }}>社区 {p(s.sources.community)} · 分享 {p(s.sources.link)} · 直接 {p(s.sources.direct)}</span>;
}

function worst(rows?: NodeRow[]) {
  return (rows ?? []).filter((n) => !n.is_ending && n.reaches >= 3 && (n.drop_rate ?? 0) > 0).sort((a, b) => (b.drop_rate ?? 0) - (a.drop_rate ?? 0))[0];
}
function WorstNode({ rows }: { rows?: NodeRow[] }) {
  const w = worst(rows);
  return w ? <>最多在「{w.title}」</> : <>还没有明显的流失点</>;
}

/** 结局图鉴：场景图 + 类型标签 + 宋体结局名 + Cinzel 占比 + 发光进度线 */
function Endings({ summary, map }: { summary: Summary; map: MapData }) {
  const total = summary.endings.reduce((a, e) => a + e.count, 0);
  const g = map.graph as any;
  const endingNodes: any[] = (g?.nodes ?? []).filter((n: any) => n.is_ending);
  const rows = endingNodes.map((n) => {
    const e = summary.endings.find((x) => x.node_id === n.id);
    return { n, count: e?.count ?? 0, ms: e?.avg_duration_ms ?? null, k: e?.avg_nodes ?? null };
  }).sort((a, b) => b.count - a.count);
  const tone = (t?: string | null) => (t === "good" ? { c: "var(--moss)", txt: "text-good", label: "GOOD · 好结局" } : t === "bad" ? { c: "var(--ember)", txt: "text-bad", label: "BAD · 坏结局" } : { c: "var(--text-3)", txt: "text-t2", label: "OPEN · 中性结局" });
  return (
    <Section kicker="THE ENDINGS" title="结局图鉴"
      aside={<span className="font-mono text-[11px] text-t3" style={{ letterSpacing: "0.08em" }}>已完成的 {int(total)} 局里，各结局的占比</span>}>
      <div className="grid gap-6" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
        {rows.map(({ n, count, ms, k }) => {
          const t = tone(n.ending_type);
          const share = total ? count / total : null;
          return (
            <article key={n.id} className="relative flex flex-col overflow-hidden bg-bg1" style={{ boxShadow: "0 0 0 1px var(--line), 0 24px 60px var(--shadow)" }}>
              <div className="relative h-[150px]">
                <Photo src={n.image_url} className="absolute inset-0" grayscale={n.ending_type === "bad"} position="50% 40%" />
                <span className="absolute inset-0" style={{ background: "linear-gradient(to bottom, rgba(var(--scrim-rgb),0) 40%, var(--bg-1) 100%)" }} />
                <span className={clsx("glass-flat absolute left-6 top-[18px] px-2 py-0.5 font-mono text-[10px]", t.txt)} style={{ letterSpacing: "0.2em" }}>{t.label}</span>
              </div>
              <div className="flex flex-col gap-3 px-[26px] pb-[26px] pt-1">
                <h3 className="m-0 truncate font-serif text-[22px] text-t1" style={{ fontWeight: 900, letterSpacing: "0.04em" }}>{n.title}</h3>
                <span className="font-display text-[60px] leading-none text-t1" style={{ fontWeight: 600 }}>
                  {share === null ? "—" : Math.round(share * 100)}{share !== null && <span className="text-[30px]">%</span>}
                </span>
                <span aria-hidden className="h-px bg-line2"><span className="block h-full" style={{ width: `${Math.round((share ?? 0) * 100)}%`, background: t.c, boxShadow: `0 0 8px ${t.c}` }} /></span>
                <span className="font-mono text-[11px] text-t3">
                  {count ? `平均 ${duration(ms)} 到达 · 经过 ${k === null ? "—" : k.toFixed(1)} 个场景 · ${int(count)} 局` : "还没有人走到这里"}
                </span>
              </div>
            </article>
          );
        })}
      </div>
    </Section>
  );
}

/** 值得注意（DIRECTOR'S NOTES）：最难抉择的选择、最多人离开的地方、最常走的路线 */
function Notes({ storyId, edges, nodes, map }: { storyId: string; edges?: EdgeRow[]; nodes?: NodeRow[]; map: MapData }) {
  const hardest = useMemo(() => {
    const by = new Map<string, EdgeRow[]>();
    for (const e of edges ?? []) (by.get(e.from_node) ?? by.set(e.from_node, []).get(e.from_node)!).push(e);
    let best: { rows: EdgeRow[]; score: number } | null = null;
    for (const rows of by.values()) {
      const total = rows.reduce((a, r) => a + r.choices, 0);
      if (rows.length < 2 || total < 3) continue;
      const shares = rows.map((r) => r.choices / total);
      const ent = -shares.reduce((a, p) => a + (p > 0 ? p * Math.log(p) : 0), 0) / Math.log(rows.length);
      if (!best || ent > best.score) best = { rows: [...rows].sort((a, b) => b.choices - a.choices), score: ent };
    }
    return best;
  }, [edges]);
  const w = worst(nodes);
  const dwells = (nodes ?? []).map((n) => n.dwell_median_ms).filter((v): v is number => v !== null);
  const avgDwell = dwells.length ? dwells.reduce((a, b) => a + b, 0) / dwells.length : null;
  const g = map.graph as any;
  const title = (id: string) => g?.nodes?.find((n: any) => n.id === id)?.title ?? "";
  const route = map.top_paths?.[0];
  const routeEnd = route ? g?.nodes?.find((n: any) => n.id === (route.ending_node ?? route.path.at(-1))) : null;
  const empty = <p className="m-0 text-sm text-t3">游玩的人再多一些，这里就会有结论。</p>;
  const hTotal = hardest ? hardest.rows.reduce((a, r) => a + r.choices, 0) : 0;
  return (
    <Section kicker="DIRECTOR'S NOTES" title="值得注意">
      <div className="grid gap-14" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))" }}>
        <article className="flex flex-col gap-4 border-t border-gold pt-[22px]">
          <span className="font-mono text-[11px] text-goldtext" style={{ letterSpacing: "0.2em" }}>NOTE 01 · 最难抉择的选择</span>
          {hardest ? (
            <>
              <h3 className="m-0 text-balance font-serif text-xl leading-[1.55] text-t1" style={{ fontWeight: 700 }}>在「{hardest.rows[0].from_title}」，玩家几乎平分成{ZH_COUNT[hardest.rows.length] ?? ` ${hardest.rows.length} `}路</h3>
              <span aria-hidden className="flex h-1 gap-0.5">
                {hardest.rows.map((r) => <span key={r.edge_id} style={{ width: `${(r.choices / hTotal) * 100}%`, background: dataColor(r.choices / hTotal) }} />)}
              </span>
              <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm text-t2">
                {hardest.rows.map((r) => (
                  <li key={r.edge_id} className="flex justify-between gap-3"><span className="truncate">{r.label}</span><span className="num text-t1">{pct(r.choices / hTotal)}</span></li>
                ))}
              </ul>
            </>
          ) : empty}
        </article>
        <article className="flex flex-col gap-4 border-t border-ember pt-[22px]">
          <span className="font-mono text-[11px] text-bad" style={{ letterSpacing: "0.2em" }}>NOTE 02 · 最多人离开的地方</span>
          {w ? (
            <>
              <h3 className="m-0 text-balance font-serif text-xl leading-[1.55] text-t1" style={{ fontWeight: 700 }}>「{w.title}」流失 {pct(w.drop_rate)}</h3>
              <p className="m-0 text-sm leading-[1.85] text-t2">
                这一幕的停留中位数是 {seconds(w.dwell_median_ms)}{avgDwell ? `，全篇平均 ${seconds(avgDwell)}` : ""}。可以看看对白是不是太长，或者几个选项是不是很难分辨。
              </p>
              <Link href={`/studio/${storyId}?focus=node:${w.node_id}`} className="font-mono text-[11px] text-goldtext" style={{ letterSpacing: "0.2em" }}>在地图上定位 ›</Link>
            </>
          ) : empty}
        </article>
        <article className="flex flex-col gap-4 border-t border-teal pt-[22px]">
          <span className="font-mono text-[11px] text-teal" style={{ letterSpacing: "0.2em" }}>NOTE 03 · 最常走的路线</span>
          {route && route.sessions > 0 ? (
            <>
              <h3 className="m-0 text-balance font-serif text-xl leading-[1.55] text-t1" style={{ fontWeight: 700 }}>
                {pct(route.share)} 的玩家沿这条路走到「{routeEnd?.title ?? title(route.path.at(-1)!)}」
              </h3>
              <ol className="m-0 flex list-none flex-wrap gap-x-1 gap-y-1.5 p-0 text-[13px] text-t2">
                {route.path.map((id, i) => (
                  <li key={`${id}-${i}`} className={i === route.path.length - 1 ? "text-good" : undefined}>{title(id)}{i < route.path.length - 1 ? " ›" : ""}</li>
                ))}
              </ol>
            </>
          ) : empty}
        </article>
      </div>
    </Section>
  );
}
