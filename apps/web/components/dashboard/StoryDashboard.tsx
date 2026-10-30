"use client";
// 数据看板：单个作品（界面设计 8.1–8.3）。分页 概览 / 边流量 / 节点（路线、版本对比、改进提示是 P1，置灰）
// 筛选：版本（默认当前版本；"全部版本合计"只在概览里）、时间范围；表格和右上角小地图联动；每 3 秒轮询，页面不可见时暂停
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { EmptyState, Skeleton, Sparkline } from "@/components/ui/Decor";
import { Dropdown, Tabs } from "@/components/ui/Misc";
import { analytics, ApiError, publish, stories } from "@/lib/api";
import { duration, int, pct, seconds } from "@/lib/format";
import type { EdgeRow, NodeRow, Range } from "@/lib/types";
import { EndingBars, SourceBar, TrendChart } from "./Charts";
import { DataTable, InlineBar, LinkedMiniMap, MetricCard, NoPlays } from "./Parts";

type Tab = "overview" | "edges" | "nodes" | "paths" | "compare" | "hints";
const RANGES: { value: Range; label: string }[] = [
  { value: "today", label: "今天" }, { value: "7d", label: "近 7 天" }, { value: "30d", label: "近 30 天" }, { value: "all", label: "全部时间" },
];
const POLL = { refetchInterval: 3000, refetchIntervalInBackground: false } as const;
/** 趋势图跟随时间筛选；"今天"只有一个点，改为显示近 7 天（图下方会注明） */
const trendRange = (r: Range): Range => (r === "today" ? "7d" : r);

function EdgeTrend({ storyId, edgeId, version, range }: { storyId: string; edgeId: string; version: string | null; range: Range }) {
  const q = useQuery({ queryKey: ["edgeTrend", storyId, edgeId, version, range], queryFn: () => analytics.edgeTrend(storyId, edgeId, { version, range: trendRange(range) }) });
  if (!q.data) return <Skeleton className="h-[160px]" />;
  return <TrendChart height={160} days={q.data.days.map((d) => d.date)} series={[{ name: "选择次数", data: q.data.days.map((d) => d.choices) }]} />;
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
  // "全部版本合计"只在概览里提供；其他分页回到当前版本
  const version = tab !== "overview" && versionParam === "all" ? null : versionParam;
  const f = { version, range };
  const mapVersion = version === "all" ? null : version;
  const enabled = !!detail.data?.current_version;
  const summary = useQuery({ queryKey: ["summary", storyId, f], queryFn: () => analytics.summary(storyId, f), enabled: enabled && tab === "overview", ...POLL });
  const trend = useQuery({ queryKey: ["trend", storyId, f], queryFn: () => analytics.trend(storyId, { version, range: trendRange(range) }), enabled: enabled && tab === "overview", ...POLL });
  const [fromNode, setFromNode] = useState<string>("__all__");
  const edges = useQuery({ queryKey: ["edges", storyId, mapVersion, range], queryFn: () => analytics.edges(storyId, { version: mapVersion, range }), enabled: enabled && tab === "edges", ...POLL });
  const nodes = useQuery({ queryKey: ["nodes", storyId, mapVersion, range], queryFn: () => analytics.nodes(storyId, { version: mapVersion, range }), enabled: enabled && tab === "nodes", ...POLL });
  const map = useQuery({ queryKey: ["map", storyId, mapVersion, range], queryFn: () => analytics.map(storyId, { version: mapVersion, range }), enabled, ...POLL });

  const [hl, setHl] = useState<{ kind: "node" | "edge"; id: string } | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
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
    return <EmptyState title={nf ? "找不到这个故事" : "连接不太顺畅，再试一次"}><Link href="/dashboard" className="text-sm text-gold">返回数据看板</Link></EmptyState>;
  }
  if (!detail.data) return <Skeleton className="h-40" />;
  if (!detail.data.current_version)
    return (
      <EmptyState title="这个故事还没有发布">
        <Link href={`/studio/${storyId}`} className="text-sm text-gold hover:text-goldhi">回到故事工坊</Link>
      </EmptyState>
    );

  const s = summary.data;
  const noPlays = map.data && map.data.plays === 0 && (tab !== "overview" || (s && s.plays === 0 && s.playing === 0));
  const vOpts = [
    ...(versions.data ?? []).map((v) => ({ value: v.id, label: `v${v.version_no}${v.is_current ? "（当前）" : ""}` })),
    ...(tab === "overview" ? [{ value: "all", label: "全部版本合计" }] : []),
  ];
  const delta = (a?: number | null, b?: number | null) => (a === null || a === undefined || !b ? null : (a - b) / b);

  return (
    <div>
      <div className="flex items-start justify-between gap-8">
        <div className="min-w-0 flex-1">
          <div className="flex items-end justify-between gap-6">
            <h1 className="truncate font-serif text-xl text-t1">{detail.data.brief?.title ?? detail.data.story.title}</h1>
            <div className="flex shrink-0 items-center gap-6 text-sm">
              <span className="tag">版本</span>
              <Dropdown ariaLabel="版本" value={versionParam ?? detail.data.current_version.id}
                onChange={(v) => set({ version: v === detail.data!.current_version!.id ? null : v })} options={vOpts} />
              <Dropdown ariaLabel="时间范围" value={range} onChange={(v) => set({ range: v })} options={RANGES} />
            </div>
          </div>
          <Tabs<Tab> className="mt-6 border-b border-line" value={tab} onChange={(t) => { set({ tab: t, focus: null }); setHl(null); setExpanded(null); }}
            items={[
              { value: "overview", label: "概览" }, { value: "edges", label: "边流量" }, { value: "nodes", label: "节点" },
              { value: "paths", label: "路线", disabled: true, hint: "下一期开放" }, { value: "compare", label: "版本对比", disabled: true, hint: "下一期开放" },
              { value: "hints", label: "改进提示", disabled: true, hint: "下一期开放" },
            ]} />
        </div>
        <LinkedMiniMap storyId={storyId} data={map.data} highlight={hl} />
      </div>

      <div className="mt-8">
        {noPlays ? <NoPlays storyId={storyId} /> : (
          <>
            {tab === "overview" && (
              !s ? <div className="grid grid-cols-4 gap-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div> : (
                <div className="space-y-12">
                  <div className="grid grid-cols-4 gap-4">
                    <MetricCard value={int(s.plays)} label="游玩" delta={delta(s.plays, s.prev_plays)} sub={`进行中 ${s.playing} 局 · ${int(s.players)} 位玩家`} />
                    <MetricCard value={pct(s.completion_rate)} label="完成率" delta={delta(s.completion_rate, s.prev_completion_rate)} sub="只算已经结束的局" />
                    <MetricCard value={duration(s.avg_duration_ms)} label="平均时长" />
                    <MetricCard value={s.avg_nodes === null ? "—" : s.avg_nodes.toFixed(1)} label="经过节点" sub={`流失率 ${pct(s.drop_rate)}`} />
                  </div>
                  <section>
                    <h3 className="tag mb-4">趋势</h3>
                    <div className="border border-line bg-bg1 px-4 py-4">
                      {trend.data ? (
                        <TrendChart days={trend.data.days.map((d) => d.date)} series={[
                          { name: "游玩", data: trend.data.days.map((d) => d.plays) },
                          { name: "完成率", data: trend.data.days.map((d) => d.completion_rate), percent: true, color: "gold" },
                        ]} />
                      ) : <Skeleton className="h-[220px]" />}
                      <div className="mt-2 flex gap-6 text-xs text-t3">
                        <span className="flex items-center gap-2"><span className="h-px w-4 bg-teal" />游玩</span>
                        <span className="flex items-center gap-2"><span className="h-px w-4 bg-gold" />完成率</span>
                        <span className="ml-auto">{range === "today" ? "按天的趋势：显示近 7 天" : `按天：${RANGES.find((x) => x.value === range)?.label}`}</span>
                      </div>
                    </div>
                  </section>
                  <div className="grid grid-cols-2 gap-10">
                    <section><h3 className="tag mb-4">结局分布</h3><EndingBars endings={s.endings} /></section>
                    <section><h3 className="tag mb-4">来源</h3><SourceBar sources={s.sources} /></section>
                  </div>
                </div>
              )
            )}

            {tab === "edges" && (
              <div className="space-y-4">
                <div className="flex items-center gap-4 text-sm">
                  <span className="tag">起点</span>
                  <Dropdown ariaLabel="按起点筛选" value={fromNode} onChange={setFromNode} options={fromOptions} className="min-w-[180px]" />
                  <span className="ml-auto text-xs text-t3">点击表头排序 · 点击一行展开每日趋势</span>
                </div>
                {!edges.data ? <Skeleton className="h-64" /> : (
                  <DataTable<EdgeRow> rows={edgeRows} rowKey={(e) => e.edge_id} initialSort={{ key: "choices", dir: -1 }}
                    onHover={(e) => setHl(e ? { kind: "edge", id: e.edge_id } : null)}
                    onClick={(e) => { setHl({ kind: "edge", id: e.edge_id }); setExpanded((x) => (x === e.edge_id ? null : e.edge_id)); }}
                    expanded={expanded}
                    renderExpanded={(e) => <EdgeTrend storyId={storyId} edgeId={e.edge_id} version={mapVersion} range={range} />}
                    cols={[
                      { key: "path", label: "起点 → 选项 → 终点", width: "30%", sort: (e) => e.from_title ?? "", render: (e) => (
                        <span className="text-t2"><span className="text-t1">{e.from_title}</span> → <span className="text-gold">{e.label}</span> → {e.to_title}</span>
                      ) },
                      { key: "choices", label: "选择次数", align: "right", sort: (e) => e.choices, render: (e) => int(e.choices) },
                      { key: "share", label: "起点内占比", align: "right", width: "13%", sort: (e) => e.share_in_node, render: (e) => <>{pct(e.share_in_node)}<InlineBar v={e.share_in_node} /></> },
                      { key: "global", label: "全局占比", align: "right", sort: (e) => e.share_global, render: (e) => pct(e.share_global) },
                      { key: "players", label: "人数", align: "right", sort: (e) => e.players, render: (e) => int(e.players) },
                      { key: "dwell", label: "停留中位数", align: "right", sort: (e) => e.dwell_median_ms, render: (e) => seconds(e.dwell_median_ms) },
                      { key: "after", label: "之后完成率", align: "right", sort: (e) => e.completion_after, render: (e) => pct(e.completion_after) },
                      { key: "drops", label: "之后流失", align: "right", sort: (e) => e.drops_after, render: (e) => <span className={e.drops_after ? "text-ember" : ""}>{int(e.drops_after)}</span> },
                      { key: "trend", label: "7 天", align: "right", width: "96px", render: (e) => <Sparkline data={e.trend7d} width={64} /> },
                    ]} />
                )}
              </div>
            )}

            {tab === "nodes" && (
              !nodes.data ? <Skeleton className="h-64" /> : (
                <DataTable<NodeRow> rows={nodes.data} rowKey={(n) => n.node_id} initialSort={{ key: "reaches", dir: -1 }}
                  onHover={(n) => setHl(n ? { kind: "node", id: n.node_id } : null)} onClick={(n) => setHl({ kind: "node", id: n.node_id })}
                  cols={[
                    { key: "title", label: "节点", width: "26%", sort: (n) => n.title, render: (n) => (
                      <span className="flex items-center gap-2"><span className="font-serif text-t1">{n.title}</span>{n.is_ending && <span className="tag">结局</span>}</span>
                    ) },
                    { key: "reaches", label: "到达次数", align: "right", sort: (n) => n.reaches, render: (n) => int(n.reaches) },
                    { key: "players", label: "到达人数", align: "right", sort: (n) => n.players, render: (n) => int(n.players) },
                    { key: "rate", label: "到达率", align: "right", sort: (n) => n.reach_rate, render: (n) => <>{pct(n.reach_rate)}<InlineBar v={n.reach_rate} /></> },
                    { key: "dwell", label: "停留中位数", align: "right", sort: (n) => n.dwell_median_ms, render: (n) => seconds(n.dwell_median_ms) },
                    { key: "drops", label: "流失人数", align: "right", sort: (n) => n.drops, render: (n) => int(n.drops) },
                    { key: "droprate", label: "流失率", align: "right", sort: (n) => n.drop_rate, render: (n) => (
                      <span className={(n.drop_rate ?? 0) >= 0.2 ? "text-ember" : ""}>{pct(n.drop_rate)}</span>
                    ) },
                    { key: "out", label: "选项数", align: "right", sort: (n) => n.out_degree, render: (n) => int(n.out_degree) },
                  ]} />
              )
            )}
          </>
        )}
      </div>
    </div>
  );
}
