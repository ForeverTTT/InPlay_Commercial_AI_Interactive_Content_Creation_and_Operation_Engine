"use client";
// 边（界面设计 6.3、4.5）：1px 冷青细线 + 箭头；小光点沿边的方向一直缓慢流动（3 秒走完一条边）；
// 悬停或选中时中间显示选项文字；选中节点的入边和出边变亮、光点变密。新生成的边先有一道细光走过。
import { BaseEdge, EdgeLabelRenderer, getBezierPath, type Edge, type EdgeProps } from "@xyflow/react";
import clsx from "clsx";
import { memo } from "react";

export interface FlowEdgeData extends Record<string, unknown> {
  label: string;
  hot: boolean;       // 和选中节点相连
  hover: boolean;
  fresh: boolean;     // 刚生成：先走一道细光
  error: boolean;
}

export function Dots({ path, count, color, dur = 3, r = 2 }: { path: string; count: number; color: string; dur?: number; r?: number }) {
  return (
    <>
      {Array.from({ length: count }).map((_, i) => (
        <circle key={i} r={r} className="flow-dot" style={{ fill: color, filter: `drop-shadow(0 0 3px ${color})` }}>
          <animateMotion dur={`${dur}s`} repeatCount="indefinite" path={path} begin={`${(-i * dur) / count}s`} />
        </circle>
      ))}
    </>
  );
}

export const FlowEdge = memo(function FlowEdge(p: EdgeProps<Edge<FlowEdgeData, "flow">>) {
  const [path, lx, ly] = getBezierPath({ sourceX: p.sourceX, sourceY: p.sourceY, targetX: p.targetX, targetY: p.targetY,
    sourcePosition: p.sourcePosition, targetPosition: p.targetPosition });
  const d = p.data!;
  const lit = d.hot || p.selected || d.hover;
  const color = d.error ? "var(--ember)" : "var(--teal)";
  return (
    <>
      <BaseEdge id={p.id} path={path} markerEnd={`url(#${d.error ? "arrow-ember" : lit ? "arrow-teal-hi" : "arrow-teal"})`}
        style={{ stroke: color, strokeWidth: lit ? 1.6 : 1, strokeOpacity: lit ? 1 : 0.55 }} interactionWidth={16} />
      <Dots path={path} count={lit ? 3 : 1} color={color} />
      {d.fresh && (
        <circle r={2.5} className="flow-dot" style={{ fill: "var(--gold-hi)", filter: "drop-shadow(0 0 6px var(--gold))" }}>
          <animateMotion dur="0.6s" repeatCount="1" path={path} fill="freeze" />
          <animate attributeName="opacity" values="1;1;0" dur="0.9s" fill="freeze" />
        </circle>
      )}
      {(lit || p.selected) && d.label && (
        <EdgeLabelRenderer>
          <div className={clsx("nodrag nopan pointer-events-none absolute max-w-[180px] truncate border bg-bg1 px-2 py-0.5 text-xs fade-in",
            p.selected ? "border-gold text-goldtext" : "border-line text-t2")}
            style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)` }}>
            {d.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
});

/** 箭头定义（marker 的颜色用 style 引用 CSS 变量） */
export function MarkerDefs() {
  const m = (id: string, color: string, op = 1) => (
    <marker key={id} id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse"
      orient="auto-start-reverse">
      <path d="M0,1 L9,5 L0,9 z" style={{ fill: color, fillOpacity: op }} />
    </marker>
  );
  return (
    <svg width="0" height="0" className="absolute">
      <defs>
        {m("arrow-teal", "var(--teal)", 0.6)}
        {m("arrow-teal-hi", "var(--teal)")}
        {m("arrow-ember", "var(--ember)")}
        {m("arrow-gold", "var(--gold)")}
        {[0, 1, 2, 3].map((i) => m(`arrow-data-${i}`, `var(--data-${i})`))}
      </defs>
    </svg>
  );
}
