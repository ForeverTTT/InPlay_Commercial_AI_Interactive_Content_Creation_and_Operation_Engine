"use client";
// 看板图表（界面设计第 8 节）：故事流向图（主图）和趋势图；都是 SVG，颜色全部来自主题变量，深浅模式自动切换
import { useMemo, useState } from "react";
import clsx from "clsx";
import { dataColor, int, pct } from "@/lib/format";
import type { MapData } from "@/lib/types";

type Hl = { kind: "node" | "edge"; id: string } | null;
const W = 1312;

/** 按"从起点出发的最长步数"分列；结局统一放最后一列；同一列按前一列的平均位置排序，减少交叉 */
function flowLayout(nodes: any[], edges: any[], start: string | undefined) {
  const out = new Map<string, string[]>();
  const inn = new Map<string, string[]>();
  for (const e of edges) {
    (out.get(e.from) ?? out.set(e.from, []).get(e.from)!).push(e.to);
    (inn.get(e.to) ?? inn.set(e.to, []).get(e.to)!).push(e.from);
  }
  const depth = new Map<string, number>();
  const visit = (id: string, seen: Set<string>): number => {
    if (depth.has(id)) return depth.get(id)!;
    if (seen.has(id)) return 0;
    seen.add(id);
    const preds = inn.get(id) ?? [];
    const d = id === start || !preds.length ? 0 : Math.max(...preds.map((p) => visit(p, seen) + 1));
    depth.set(id, d);
    return d;
  };
  for (const n of nodes) visit(n.id, new Set());
  const nonEnd = nodes.filter((n) => !n.is_ending).map((n) => depth.get(n.id) ?? 0);
  const last = Math.max(1, ...nonEnd.map((d) => d + 1));
  for (const n of nodes) if (n.is_ending) depth.set(n.id, last);
  const cols: string[][] = Array.from({ length: last + 1 }, () => []);
  for (const n of nodes) cols[depth.get(n.id) ?? 0].push(n.id);
  const row = new Map<string, number>();
  cols.forEach((col, c) => {
    if (c > 0) {
      const bary = (id: string) => {
        const ps = (inn.get(id) ?? []).map((p) => row.get(p)).filter((v): v is number => v !== undefined);
        return ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : 0;
      };
      col.sort((a, b) => bary(a) - bary(b));
    }
    col.forEach((id, i) => row.set(id, col.length > 1 ? i / (col.length - 1) : 0.5));
  });
  return { cols, depth, row };
}

function splitTitle(t: string, per: number): string[] {
  const s = Array.from(t);
  if (s.length <= per) return [t];
  const half = Math.min(per, Math.ceil(s.length / 2));
  const a = s.slice(0, half).join("");
  const rest = s.slice(half);
  const b = rest.length > per ? `${rest.slice(0, per - 1).join("")}…` : rest.join("");
  return [a, b];
}

/** 故事流向（界面设计 8.2）：线的粗细 = 人数，颜色 = 同一分岔点里的占比（冷 → 暖）；悬停看选项原文，点击跳到工坊数据视图 */
/** 知识库模式：选项按判定着色（合规 / 有风险 / 违规） */
export const VERDICT_COLOR: Record<string, string> = { compliant: "var(--moss)", risky: "var(--warn)", violation: "var(--ember)", neutral: "var(--text-3)" };

export function StoryFlow({ data, highlight, onEdge, onNode, compact = false, byVerdict = false }:
  { data: MapData; highlight?: Hl; onEdge?: (id: string) => void; onNode?: (id: string) => void; compact?: boolean; byVerdict?: boolean }) {
  const g = data.graph as any;
  const [hover, setHover] = useState<string | null>(null);
  const L = useMemo(() => {
    if (!g?.nodes?.length) return null;
    const { cols, depth, row } = flowLayout(g.nodes, g.edges, g.start_node);
    const n = cols.length;
    const step = (W - 8) / Math.max(1, n - 1);
    const CW = Math.max(64, Math.min(96, step - 36));
    const maxRows = Math.max(...cols.map((c) => c.length));
    const rowGap = compact ? 60 : 72;
    const H = Math.max(260, maxRows * rowGap);
    const pos = new Map<string, { x: number; y: number }>();
    cols.forEach((col, c) =>
      col.forEach((id) => {
        const h = (col.length - 1) * rowGap;
        pos.set(id, { x: Math.min(W - CW, c * step), y: (H - h) / 2 + (row.get(id) ?? 0.5) * h });
      }));
    return { cols, depth, pos, CW, H, step, n };
  }, [g, compact]);
  if (!g || !L) return null;
  const CH = 48;
  const maxPlayers = Math.max(1, ...Object.values(data.edges).map((e) => e.players));
  const lit = (e: any) =>
    !highlight ? null : highlight.kind === "edge" ? highlight.id === e.id : e.from === highlight.id || e.to === highlight.id;
  const per = L.CW >= 90 ? 5 : 4;
  const hov = hover ? g.edges.find((e: any) => e.id === hover) : null;
  const hovStat = hover ? data.edges[hover] : null;
  const top = 40;

  return (
    <svg role="img" aria-label="故事流向：线越粗走的人越多，颜色是在同一个分岔点里被选中的占比" viewBox={`0 0 ${W} ${L.H + top + 24}`} className="block h-auto w-full">
      <g fontFamily="Inter, Noto Sans SC, sans-serif" fontSize={10} letterSpacing={1.5} textAnchor="middle" style={{ fill: "var(--text-3)" }}>
        {L.cols.map((_, c) => (
          <text key={c} x={Math.min(W - L.CW, c * L.step) + L.CW / 2} y={12}>
            {c === 0 ? "START" : c === L.n - 1 ? "ENDINGS" : String(c).padStart(2, "0")}
          </text>
        ))}
      </g>
      <g transform={`translate(0,${top})`}>
        {[...g.edges].sort((a: any, b: any) => (data.edges[a.id]?.players ?? 0) - (data.edges[b.id]?.players ?? 0)).map((e: any) => {
          const a = L.pos.get(e.from), b = L.pos.get(e.to);
          if (!a || !b) return null;
          const st = data.edges[e.id];
          const x1 = a.x + L.CW, y1 = a.y, x2 = b.x, y2 = b.y;
          const dx = Math.max(28, (x2 - x1) / 2);
          const on = lit(e);
          const isHover = hover === e.id;
          const w = st?.players ? 1.2 + (st.players / maxPlayers) * 12 : 1.2;
          return (
            <path key={e.id} d={`M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`} fill="none"
              onMouseEnter={() => setHover(e.id)} onMouseLeave={() => setHover(null)} onClick={() => onEdge?.(e.id)}
              style={{
                stroke: on || isHover ? "var(--gold-text)"
                  : byVerdict ? (VERDICT_COLOR[e.assessment?.verdict ?? (e.condition === "pass" ? "compliant" : e.condition === "fail" ? "violation" : "")] ?? "var(--line-2)")
                  : st?.players ? dataColor(st.share_in_node) : "var(--line-2)",
                strokeWidth: w, strokeOpacity: on === false ? 0.22 : on || isHover ? 1 : 0.74, strokeLinecap: "round",
                cursor: onEdge ? "pointer" : undefined, transition: "stroke 240ms var(--ease), stroke-opacity 240ms var(--ease)",
              }} />
          );
        })}
        {g.nodes.map((n: any) => {
          const p = L.pos.get(n.id);
          if (!p) return null;
          const isStart = n.id === g.start_node;
          const on = highlight ? (highlight.kind === "node" ? highlight.id === n.id : (() => {
            const he = g.edges.find((e: any) => e.id === highlight.id);
            return he ? he.from === n.id || he.to === n.id : false;
          })()) : false;
          const border = on || (hov && (hov.from === n.id || hov.to === n.id)) ? "var(--gold-text)" : isStart ? "var(--gold)" : "var(--line-2)";
          const lines = splitTitle(n.title ?? "", per);
          return (
            <g key={n.id} onClick={() => onNode?.(n.id)} style={{ cursor: onNode ? "pointer" : undefined }}>
              <title>{n.title}</title>
              <rect x={p.x} y={p.y - CH / 2} width={L.CW} height={CH} rx={10} style={{ fill: "var(--glass-solid)", stroke: border, strokeWidth: 1 }} />
              {n.is_ending && <rect x={p.x} y={p.y - CH / 2} width={L.CW} height={2} style={{ fill: n.ending_type === "bad" ? "var(--ember)" : n.ending_type === "good" ? "var(--moss)" : "var(--text-3)" }} />}
              {lines.map((ln, i) => (
                <text key={i} x={p.x + L.CW / 2} y={p.y + (i - (lines.length - 1) / 2) * 16 + 4.5} textAnchor="middle"
                  fontFamily="Inter, Noto Sans SC, sans-serif" fontSize={12} fontWeight={600} style={{ fill: "var(--text-1)" }}>{ln}</text>
              ))}
            </g>
          );
        })}
        {hov && hovStat && (() => {
          const a = L.pos.get(hov.from), b = L.pos.get(hov.to);
          if (!a || !b) return null;
          const mx = Math.min(W - 200, Math.max(0, (a.x + L.CW + b.x) / 2 - 98));
          const my = (a.y + b.y) / 2 - 31;
          return (
            <g pointerEvents="none">
              <rect x={mx} y={my} width={196} height={62} rx={12} style={{ fill: "var(--glass-solid)", stroke: "var(--line-2)", strokeWidth: 1 }} />
              <text x={mx + 14} y={my + 24} fontFamily="Inter, Noto Sans SC, sans-serif" fontSize={13} fontWeight={600} style={{ fill: "var(--text-1)" }}>
                {Array.from(hov.label as string).slice(0, 12).join("")}{Array.from(hov.label as string).length > 12 ? "…" : ""}
              </text>
              <text x={mx + 14} y={my + 47} fontFamily="Inter, Noto Sans SC, sans-serif" fontSize={11} style={{ fill: "var(--text-2)" }}>
                {int(hovStat.choices)} 次 · 起点内 {pct(hovStat.share_in_node)} · 之后完成 {pct(hovStat.completion_after)}
              </text>
            </g>
          );
        })()}
      </g>
    </svg>
  );
}

/** 趋势（界面设计 8.2）：每天游玩 = 冷青实线 + 浅面积；完成率 = 暗金虚线；自动标出峰值 */
export function TrendLine({ days, height = 220, single }: { days: { date: string; plays?: number; completion_rate?: number | null; choices?: number }[]; height?: number; single?: "choices" }) {
  const TW = W, TH = height, PAD = 8, B = TH - 36;
  const vals = days.map((d) => (single === "choices" ? d.choices : d.plays) ?? 0);
  const max = Math.max(1, ...vals) * 1.15;
  const n = Math.max(1, days.length - 1);
  const pts = vals.map((v, i) => [PAD + (i * (TW - 2 * PAD)) / n, B - (v / max) * (B - 20)] as const);
  const line = (ps: readonly (readonly [number, number])[]) => (ps.length ? `M${ps.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" L")}` : "");
  const cr = single ? [] : days.map((d, i) => (d.completion_rate === null || d.completion_rate === undefined ? null : [pts[i][0], B - d.completion_rate * (B - 20)] as const))
    .filter((p): p is readonly [number, number] => !!p);
  const peakI = vals.indexOf(Math.max(...vals));
  const peak = pts[peakI];
  // 8 天以内每天都标；更长的区间取 5 个等距刻度
  const ticks = days.length <= 8 ? days.map((_, i) => i) : [0, Math.round(n / 4), Math.round(n / 2), Math.round((3 * n) / 4), n];
  if (!days.length) return <p className="py-10 text-center text-sm text-t3">这段时间还没有数据</p>;
  return (
    <svg role="img" aria-label={`每天${single ? "选择" : "游玩"}趋势，峰值 ${days[peakI]?.date ?? ""} ${vals[peakI] ?? 0}`} viewBox={`0 0 ${TW} ${TH}`} className="block h-auto w-full">
      {[0, 0.5, 1].map((f) => <line key={f} x1={0} x2={TW} y1={B - f * (B - 20)} y2={B - f * (B - 20)} style={{ stroke: "var(--line)", strokeWidth: 1 }} />)}
      {pts.length > 1 && <path d={`${line(pts)} L${pts.at(-1)![0]},${B} L${pts[0][0]},${B} Z`} style={{ fill: "var(--teal)", fillOpacity: 0.1 }} />}
      <path d={line(pts)} style={{ fill: "none", stroke: "var(--teal)", strokeWidth: 1.6, strokeLinejoin: "round" }} />
      {cr.length > 1 && <path d={line(cr)} style={{ fill: "none", stroke: "var(--gold)", strokeWidth: 1.2, strokeDasharray: "4 4" }} />}
      {peak && vals[peakI] > 0 && (
        <>
          <line x1={peak[0]} x2={peak[0]} y1={peak[1]} y2={B} style={{ stroke: "var(--gold-text)", strokeWidth: 1, strokeDasharray: "2 3" }} />
          <circle cx={peak[0]} cy={peak[1]} r={4} style={{ fill: "var(--bg-0)", stroke: "var(--gold-text)", strokeWidth: 1.5 }} />
          <text x={Math.min(TW - 170, peak[0] + 12)} y={Math.max(14, peak[1] - 6)} fontFamily="Inter, Noto Sans SC, sans-serif" fontSize={12} style={{ fill: "var(--gold-text)" }}>
            {days[peakI].date.slice(5).replace("-", "/")} · {int(vals[peakI])} {single ? "次" : "局"} · PEAK
          </text>
        </>
      )}
      <g fontFamily="Inter, Noto Sans SC, sans-serif" fontSize={10} style={{ fill: "var(--text-3)" }}>
        {ticks.map((i) => (
          <text key={i} x={Math.min(TW - 36, pts[i]?.[0] ?? 0)} y={TH - 12} textAnchor={i === 0 ? "start" : "middle"}>{days[i]?.date.slice(5).replace("-", "/")}</text>
        ))}
      </g>
    </svg>
  );
}

/** 分组横向条形图：分类 → 知识点做对率；低于 threshold 标红（培训报告第二章） */
export function Bars({ groups, threshold = 0.6 }: { groups: { label: string; value: number | null; items: { label: string; value: number | null; note?: string }[] }[]; threshold?: number }) {
  return (
    <div className="flex flex-col gap-6">
      {groups.map((g) => (
        <div key={g.label}>
          <div className="mb-2 flex items-baseline justify-between">
            <span className="text-sm font-semibold text-t1">{g.label}</span>
            <span className="text-xs text-t3">掌握度 {g.value === null ? "—" : pct(g.value)}</span>
          </div>
          <div className="flex flex-col gap-1.5">
            {g.items.map((it) => {
              const low = it.value !== null && it.value < threshold;
              return (
                <div key={it.label} className="grid items-center gap-3" style={{ gridTemplateColumns: "minmax(140px, 220px) 1fr 64px" }}>
                  <span className="truncate text-[13px] text-t2" title={it.label}>{it.label}</span>
                  <span className="relative h-2.5 rounded-full bg-sunk">
                    {it.value !== null && <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(2, it.value * 100)}%`, background: low ? "linear-gradient(90deg, color-mix(in srgb, var(--ember) 45%, transparent), color-mix(in srgb, var(--ember) 80%, transparent))" : "linear-gradient(90deg, color-mix(in srgb, var(--moss) 45%, transparent), color-mix(in srgb, var(--moss) 80%, transparent))" }} />}
                    <span aria-hidden className="absolute inset-y-[-3px] w-px bg-t3" style={{ left: `${threshold * 100}%` }} />
                  </span>
                  <span className={clsx("num text-right text-xs", low ? "text-bad" : "text-t2")}>{it.value === null ? (it.note ?? "—") : pct(it.value)}</span>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/** 占比条：合规 / 有风险 / 违规 / 中性（培训报告第五章） */
export function StackBar({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const total = parts.reduce((a, b) => a + b.value, 0);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex h-4 w-full gap-0.5 overflow-hidden rounded-full bg-sunk">
        {total > 0 && parts.filter((p) => p.value > 0).map((p) => (
          <span key={p.label} title={`${p.label} ${p.value}`} style={{ width: `${(p.value / total) * 100}%`, background: p.color, opacity: 0.7 }} />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-t3">
        {parts.map((p) => (
          <span key={p.label} className="flex items-center gap-2">
            <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: p.color, opacity: 0.7 }} />{p.label} {int(p.value)}{total ? ` · ${pct(p.value / total)}` : ""}
          </span>
        ))}
      </div>
    </div>
  );
}
