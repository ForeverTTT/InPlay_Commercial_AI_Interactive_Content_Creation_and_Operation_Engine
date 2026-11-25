"use client";
// 数据视图的节点和边（界面设计 6.6、工程架构设计 11.6）
// 边：颜色按 share_in_node 取数据渐变色，宽度 1–6px 按人数，光点 1–4 个按人数；热门路线用暗金虚线叠加
// 节点：亮度按到达率；流失节点右上角 ember 数字；结局节点显示占比
import { BaseEdge, EdgeLabelRenderer, getBezierPath, Handle, Position, type Edge, type EdgeProps, type Node, type NodeProps } from "@xyflow/react";
import clsx from "clsx";
import { memo } from "react";
import { CornerMarks } from "@/components/ui/Decor";
import { dataColor, ENDING_LABEL, int, pct } from "@/lib/format";
import { NODE_H, NODE_W } from "@/lib/graph/layout";
import type { EdgeRow, NodeRow } from "@/lib/types";
import { Dots } from "./FlowEdge";

export interface DataNodeData extends Record<string, unknown> {
  title: string;
  tag: string;
  isStart: boolean;
  isEnding: boolean;
  endingType?: string | null;
  stat?: NodeRow;
  endingShare: number | null;
  highlight: boolean;
}

export const DataNode = memo(function DataNode({ data, selected }: NodeProps<Node<DataNodeData, "data">>) {
  const reach = data.stat?.reach_rate ?? 0;
  const lum = 0.35 + 0.65 * Math.min(1, reach);
  const lit = selected || data.highlight;
  return (
    <>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <div className="relative">
        <div className={clsx("node-glow relative overflow-hidden rounded-[14px]", lit ? "gold" : "teal")}
          style={{ width: NODE_W, height: NODE_H, opacity: lum, background: "var(--glass-solid)" }}>
          {data.isEnding && <div className={clsx("absolute inset-x-0 top-0 h-[2px]", data.endingType === "good" ? "bg-moss" : data.endingType === "bad" ? "bg-ember" : "bg-t3")} />}
          <div className="flex h-full flex-col justify-between px-3.5 py-3">
            <div className="flex items-center justify-between">
              <span className="tag text-[11px]">{data.isEnding ? `结局 · ${ENDING_LABEL[data.endingType ?? "neutral"]}` : data.tag}</span>
              <span className="num text-xs text-t2">{pct(data.stat?.reach_rate ?? null)}</span>
            </div>
            <h4 className="m-0 line-clamp-2 text-[14px] font-semibold leading-snug text-t1">{data.title}</h4>
            <div className="num flex items-center justify-between text-[11px] text-t3">
              <span>到达 {int(data.stat?.players ?? 0)} 人</span>
              {data.isEnding && <span className="num text-lg font-medium text-t1">{pct(data.endingShare)}</span>}
            </div>
          </div>
        </div>
        {!!data.stat?.drops && !data.isEnding && (
          <span title="在这里离开的人数" className="num absolute -right-2 -top-2 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-ember px-1 text-[10px] font-semibold text-white">{data.stat.drops}</span>
        )}
        {data.isStart && <span className="absolute -left-7 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full bg-gold text-[10px] font-semibold text-[var(--btn-ink)]">序</span>}
        <CornerMarks show={!!selected} inset={-6} size={10} />
      </div>
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </>
  );
});

export interface DataEdgeData extends Record<string, unknown> {
  label: string;
  stat?: EdgeRow;
  maxPlayers: number;
  topPaths: number[];   // 属于哪几条热门路线（0–2）
  showPaths: boolean;
  highlight: boolean;
}

export const DataEdge = memo(function DataEdge(p: EdgeProps<Edge<DataEdgeData, "data">>) {
  const [path, lx, ly] = getBezierPath({ sourceX: p.sourceX, sourceY: p.sourceY, targetX: p.targetX, targetY: p.targetY,
    sourcePosition: p.sourcePosition, targetPosition: p.targetPosition });
  const d = p.data!;
  const players = d.stat?.players ?? 0;
  const t = d.maxPlayers > 0 ? players / d.maxPlayers : 0;
  const width = players > 0 ? 1 + 5 * t : 1;
  const share = d.stat?.share_in_node ?? null;
  const color = players > 0 ? dataColor(share) : "var(--line)";
  const bucket = share === null ? 0 : Math.min(3, Math.floor(share * 4));
  const dots = players > 0 ? 1 + Math.round(3 * t) : 0;
  const lit = p.selected || d.highlight;
  return (
    <>
      <BaseEdge id={p.id} path={path} markerEnd={players > 0 ? `url(#arrow-data-${bucket})` : "url(#arrow-teal)"}
        style={{ stroke: color, strokeWidth: lit ? width + 1 : width, strokeOpacity: lit ? 1 : 0.85 }} interactionWidth={18} />
      {dots > 0 && <Dots path={path} count={dots} color={color} dur={3} r={1.6 + t} />}
      {d.showPaths && d.topPaths.map((k) => (
        <path key={k} d={path} fill="none" style={{ stroke: "var(--gold)", strokeWidth: 1.2, strokeDasharray: "6 5", strokeOpacity: 0.9 - k * 0.25,
          transform: `translate(0, ${(k - 1) * 4}px)` }} />
      ))}
      {lit && (
        <EdgeLabelRenderer>
          <div className="nodrag nopan pointer-events-none absolute rounded-full border border-[var(--glass-line)] bg-[var(--glass-solid)] shadow-[0_6px_16px_var(--shadow)] px-2 py-0.5 text-xs text-t1 fade-in"
            style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)` }}>
            {d.label} · <span className="num font-semibold text-t1">{pct(share)}</span>
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
});

/** 左下角图例：颜色和粗细分别代表什么；热门路线开关 */
export function MapLegend({ showPaths, onToggle, plays }: { showPaths: boolean; onToggle: () => void; plays: number }) {
  return (
    <div className="absolute bottom-5 left-6 z-10 w-[300px] rounded-[14px] border border-[var(--glass-line)] bg-[var(--glass-solid)] shadow-[0_10px_30px_var(--shadow)] px-4 py-3 text-xs text-t2">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-medium text-t1">图例</span>
        <span className="num text-t3">共 {int(plays)} 局</span>
      </div>
      <div className="mb-1 flex items-center gap-3">
        <span className="h-1.5 w-20 shrink-0 rounded-full" style={{ background: "linear-gradient(to right, var(--data-0), var(--data-1), var(--data-2), var(--data-3))" }} />
        <span>边的颜色：选择占比 低 → 高</span>
      </div>
      <div className="mb-1 flex items-center gap-3">
        <span className="flex w-20 shrink-0 items-center gap-2"><span className="h-px w-8 bg-teal" /><span className="h-[5px] w-8 bg-teal" /></span>
        <span>粗细：走过的人数</span>
      </div>
      <div className="mb-2 flex items-center gap-3">
        <span className="flex w-20 shrink-0 items-center"><span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-ember text-[10px] font-semibold text-white">3</span></span>
        <span>在这里离开的人数</span>
      </div>
      <label className="flex cursor-pointer items-center gap-3 border-t border-line pt-2">
        <input type="checkbox" checked={showPaths} onChange={onToggle} className="accent-[var(--gold)]" />
        <span className="w-[52px] shrink-0 border-t border-dashed border-gold" />
        <span>热门路线（前 3 条）</span>
      </label>
    </div>
  );
}
