"use client";
// 数据看板的通用部件：指标卡、联动小地图、可排序表格、空状态
import clsx from "clsx";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { EmptyState } from "@/components/ui/Decor";
import { Button } from "@/components/ui/Button";
import { dataColor } from "@/lib/format";
import type { MapData } from "@/lib/types";

/** 指标卡：大数字（Inter 40，等宽），下面小标签，右上角和上一个时间段相比的变化 */
export function MetricCard({ value, label, delta, sub }: { value: string; label: string; delta?: number | null; sub?: string }) {
  return (
    <div className="relative border border-line bg-bg1 px-6 py-5">
      {delta !== undefined && delta !== null && Number.isFinite(delta) && (
        <span className={clsx("num absolute right-4 top-4 flex items-center gap-0.5 text-xs", delta >= 0 ? "text-moss" : "text-ember")}>
          {delta >= 0 ? <ArrowUp size={12} strokeWidth={1.5} /> : <ArrowDown size={12} strokeWidth={1.5} />}{Math.abs(Math.round(delta * 100))}%
        </span>
      )}
      <p className="num text-2xl text-t1" style={{ fontFamily: "Inter, sans-serif" }}>{value}</p>
      <p className="tag mt-2">{label}</p>
      {sub && <p className="mt-1 text-xs text-t3">{sub}</p>}
    </div>
  );
}

/** 右上角小地图（320×200）：和表格联动高亮；点击跳到故事工坊的数据视图 */
export function LinkedMiniMap({ storyId, data, highlight }: { storyId: string; data?: MapData; highlight: { kind: "node" | "edge"; id: string } | null }) {
  const router = useRouter();
  const g = data?.graph;
  const box = useMemo(() => {
    if (!g?.nodes.length) return null;
    const xs = g.nodes.map((n: any) => n.pos?.x ?? 0), ys = g.nodes.map((n: any) => n.pos?.y ?? 0);
    const minX = Math.min(...xs) - 40, minY = Math.min(...ys) - 40;
    return { minX, minY, w: Math.max(...xs) + 240 - minX, h: Math.max(...ys) + 152 - minY };
  }, [g]);
  if (!g || !box) return <div className="h-[200px] w-[320px] border border-line bg-bg1" />;
  const pos = Object.fromEntries(g.nodes.map((n: any) => [n.id, n.pos ?? { x: 0, y: 0 }]));
  const hiEdge = highlight?.kind === "edge" ? g.edges.find((e: any) => e.id === highlight.id) : null;
  const focus = highlight ? `&focus=${highlight.kind}:${highlight.id}` : "";
  return (
    <button onClick={() => router.push(`/studio/${storyId}?view=data${focus}`)} title="在地图上查看"
      className="block h-[200px] w-[320px] border border-line bg-bg1 transition-colors hover:border-t3">
      <svg viewBox={`${box.minX} ${box.minY} ${box.w} ${box.h}`} className="h-full w-full" preserveAspectRatio="xMidYMid meet">
        {g.edges.map((e: any) => {
          const a = pos[e.from], b = pos[e.to];
          if (!a || !b) return null;
          const st = data?.edges[e.id];
          const on = highlight?.kind === "edge" ? highlight.id === e.id : highlight?.kind === "node" ? e.from === highlight.id || e.to === highlight.id : false;
          const x1 = a.x + 200, y1 = a.y + 56, x2 = b.x, y2 = b.y + 56;
          return <path key={e.id} d={`M${x1},${y1} C${x1 + 60},${y1} ${x2 - 60},${y2} ${x2},${y2}`} fill="none"
            style={{ stroke: on ? "var(--gold)" : st?.players ? dataColor(st.share_in_node) : "var(--line)", strokeWidth: on ? 10 : 4, strokeOpacity: highlight && !on ? 0.35 : 0.9 }} />;
        })}
        {g.nodes.map((n: any) => {
          const p = pos[n.id];
          const on = highlight?.kind === "node" ? highlight.id === n.id : hiEdge ? hiEdge.from === n.id || hiEdge.to === n.id : false;
          return <rect key={n.id} x={p.x} y={p.y} width={200} height={112} rx={4}
            style={{ fill: "var(--bg-2)", stroke: on ? "var(--gold)" : "var(--teal)", strokeWidth: on ? 10 : 3, strokeOpacity: on ? 1 : 0.5 }} />;
        })}
      </svg>
    </button>
  );
}

export interface Col<T> { key: string; label: string; align?: "right"; sort?: (r: T) => number | string | null; render: (r: T) => ReactNode; width?: string }

/** 表格：行高 40，1px 细线分隔，数字右对齐、等宽；点击表头排序 */
export function DataTable<T>({ rows, cols, rowKey, onHover, onClick, expanded, renderExpanded, initialSort }:
  { rows: T[]; cols: Col<T>[]; rowKey: (r: T) => string; onHover?: (r: T | null) => void; onClick?: (r: T) => void;
    expanded?: string | null; renderExpanded?: (r: T) => ReactNode; initialSort?: { key: string; dir: 1 | -1 } }) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(initialSort ?? null);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const c = cols.find((x) => x.key === sort.key);
    if (!c?.sort) return rows;
    return [...rows].sort((a, b) => {
      const va = c.sort!(a), vb = c.sort!(b);
      if (va === vb) return 0;
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      return (va > vb ? 1 : -1) * sort.dir;
    });
  }, [rows, cols, sort]);
  return (
    <div className="border border-line bg-bg1">
      <table className="w-full table-fixed border-collapse text-sm">
        <thead>
          <tr className="border-b border-line">
            {cols.map((c) => (
              <th key={c.key} style={{ width: c.width }}
                className={clsx("h-10 px-4 font-normal", c.align === "right" ? "text-right" : "text-left")}>
                <button disabled={!c.sort} onClick={() => setSort((s) => ({ key: c.key, dir: s?.key === c.key ? (s.dir === 1 ? -1 : 1) : -1 }))}
                  className={clsx("tag inline-flex items-center gap-1 whitespace-nowrap", c.sort && "hover:text-t1", sort?.key === c.key && "text-gold")}>
                  {c.label}
                  {sort?.key === c.key && (sort.dir === 1 ? <ArrowUp size={11} strokeWidth={1.5} /> : <ArrowDown size={11} strokeWidth={1.5} />)}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody onMouseLeave={() => onHover?.(null)}>
          {sorted.map((r) => {
            const k = rowKey(r);
            return [
              <tr key={k} onMouseEnter={() => onHover?.(r)} onClick={() => onClick?.(r)}
                className={clsx("h-10 border-b border-line transition-colors duration-fast hover:bg-bg2", onClick && "cursor-pointer", expanded === k && "bg-bg2")}>
                {cols.map((c) => (
                  <td key={c.key} className={clsx("truncate px-4", c.align === "right" && "num text-right")}>{c.render(r)}</td>
                ))}
              </tr>,
              expanded === k && renderExpanded ? (
                <tr key={`${k}-x`} className="border-b border-line bg-bg2"><td colSpan={cols.length} className="px-4 py-4">{renderExpanded(r)}</td></tr>
              ) : null,
            ];
          })}
        </tbody>
      </table>
    </div>
  );
}

/** 行内小条形 */
export function InlineBar({ v }: { v: number | null }) {
  return (
    <span className="ml-3 inline-block h-1.5 w-16 bg-bg2 align-middle">
      <span className="block h-full" style={{ width: `${Math.round((v ?? 0) * 100)}%`, background: dataColor(v) }} />
    </span>
  );
}

export function NoPlays({ storyId }: { storyId: string }) {
  const [copied, setCopied] = useState(false);
  const link = typeof window !== "undefined" ? `${window.location.origin}/play/${storyId}?src=link` : "";
  return (
    <EmptyState title="还没有人走进这个故事">
      <Button variant="primary" size="sm" onClick={async () => {
        try { await navigator.clipboard.writeText(link); setCopied(true); } catch { window.prompt("复制分享链接", link); }
      }}>{copied ? "已复制分享链接" : "复制分享链接"}</Button>
    </EmptyState>
  );
}
