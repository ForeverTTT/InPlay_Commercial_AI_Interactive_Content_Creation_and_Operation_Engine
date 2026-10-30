"use client";
// 图表（界面设计 8.2）：ECharts 自定义深色主题；颜色在运行时从 tokens.css 读取（不写死色值）
import { LineChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import clsx from "clsx";
import { useEffect, useRef } from "react";
import { ENDING_LABEL, int, pct } from "@/lib/format";
import type { Summary } from "@/lib/types";

echarts.use([LineChart, GridComponent, TooltipComponent, CanvasRenderer]);

const token = (n: string) => (typeof window === "undefined" ? "" : getComputedStyle(document.documentElement).getPropertyValue(`--${n}`).trim());

/** 趋势图：冷青色细线，只保留横向的弱网格线 */
export function TrendChart({ days, series, height = 220 }: { days: string[]; series: { name: string; data: (number | null)[]; percent?: boolean; color?: string }[]; height?: number }) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);
  useEffect(() => {
    if (!el.current) return;
    chart.current = echarts.init(el.current, undefined, { renderer: "canvas" });
    const ro = new ResizeObserver(() => chart.current?.resize());
    ro.observe(el.current);
    return () => { ro.disconnect(); chart.current?.dispose(); };
  }, []);
  // 轮询时数据没变就不重画（避免每 3 秒重新播放动画）
  const key = JSON.stringify([days, series]);
  useEffect(() => {
    const line = token("line"), t2 = token("text-2"), t3 = token("text-3"), bg1 = token("bg-1");
    chart.current?.setOption({
      animationDuration: 480,
      grid: { left: 44, right: series.length > 1 ? 44 : 16, top: 16, bottom: 28 },
      tooltip: { trigger: "axis", backgroundColor: bg1, borderColor: line, borderWidth: 1, textStyle: { color: t2, fontSize: 12 },
        valueFormatter: undefined, axisPointer: { lineStyle: { color: line } } },
      xAxis: { type: "category", data: days.map((d) => d.slice(5)), axisLine: { lineStyle: { color: line } }, axisTick: { show: false },
        axisLabel: { color: t3, fontSize: 11 } },
      yAxis: series.map((s, i) => ({
        type: "value", position: i === 0 ? "left" : "right", minInterval: s.percent ? undefined : 1, max: s.percent ? 1 : undefined,
        splitLine: { show: i === 0, lineStyle: { color: line, opacity: 0.5 } }, axisLabel: { color: t3, fontSize: 11, formatter: s.percent ? (v: number) => `${Math.round(v * 100)}%` : undefined },
      })),
      series: series.map((s, i) => ({
        name: s.name, type: "line", yAxisIndex: i, data: s.data, smooth: 0.25, symbol: "circle", symbolSize: 4, showSymbol: false,
        lineStyle: { width: 1.5, color: token(s.color ?? (i === 0 ? "teal" : "gold")) }, itemStyle: { color: token(s.color ?? (i === 0 ? "teal" : "gold")) },
        tooltip: { valueFormatter: (v: number | null) => (v === null || v === undefined ? "—" : s.percent ? pct(v) : int(v)) },
      })),
    }, true);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={el} style={{ height }} className="w-full" />;
}

/** 结局分布：横向条形图（不用饼图），好 / 中性 / 坏三种颜色 */
export function EndingBars({ endings }: { endings: Summary["endings"] }) {
  const total = endings.reduce((a, e) => a + e.count, 0);
  const max = Math.max(1, ...endings.map((e) => e.count));
  return (
    <ul className="space-y-3">
      {endings.map((e) => (
        <li key={e.node_id} className="grid grid-cols-[160px_1fr_88px] items-center gap-4 text-sm">
          <span className="truncate font-serif text-t1">{e.title}<span className="ml-2 font-sans text-xs text-t3">{ENDING_LABEL[e.ending_type ?? "neutral"]}</span></span>
          <span className="h-2 bg-bg2">
            <span className={clsx("block h-full", e.ending_type === "good" ? "bg-moss" : e.ending_type === "bad" ? "bg-ember" : "bg-t3")}
              style={{ width: `${(e.count / max) * 100}%`, transition: "width 480ms var(--ease)" }} />
          </span>
          <span className="num text-right text-t2">{int(e.count)} · {pct(total ? e.count / total : null)}</span>
        </li>
      ))}
      {!endings.length && <li className="text-sm text-t3">还没有人走到结局</li>}
    </ul>
  );
}

/** 来源分布：一条分段横条 */
export function SourceBar({ sources }: { sources: Summary["sources"] }) {
  const items = [
    { k: "community", label: "社区", v: sources.community, c: "bg-teal" },
    { k: "link", label: "分享链接", v: sources.link, c: "bg-gold" },
    { k: "direct", label: "直接打开", v: sources.direct, c: "bg-t3" },
  ];
  const total = items.reduce((a, x) => a + x.v, 0);
  return (
    <div>
      <div className="flex h-2 w-full overflow-hidden bg-bg2">
        {total > 0 && items.map((x) => <span key={x.k} className={x.c} style={{ width: `${(x.v / total) * 100}%` }} />)}
      </div>
      <div className="mt-3 flex gap-8 text-xs text-t2">
        {items.map((x) => (
          <span key={x.k} className="flex items-center gap-2"><span className={clsx("h-2 w-2", x.c)} />{x.label}<span className="num text-t1">{int(x.v)}</span><span className="num text-t3">{pct(total ? x.v / total : null)}</span></span>
        ))}
      </div>
    </div>
  );
}
