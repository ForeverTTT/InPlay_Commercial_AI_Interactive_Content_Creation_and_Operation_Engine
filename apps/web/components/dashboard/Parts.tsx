"use client";
// 看板通用部件（界面设计第 8 节）：片尾字幕式数字、可排序表格（无外框、细线分隔）、行内小条、空状态
import clsx from "clsx";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { EmptyState } from "@/components/ui/Decor";
import { dataColor } from "@/lib/format";

/** 数字行的一格：Cinzel 小号大写标签 → Cinzel 大数字 → 一行比较或解释（等宽字体） */
export function Ledger({ label, value, unit, sub, first, size = 64 }:
  { label: string; value: ReactNode; unit?: string; sub?: ReactNode; first?: boolean; size?: number }) {
  return (
    <div className={clsx("flex min-w-0 flex-col gap-2.5 py-10 pb-[34px]", first ? "pr-8" : "border-l border-line px-8")}>
      <span className="font-display text-[11px] text-t3" style={{ fontWeight: 600, letterSpacing: "0.4em" }}>{label}</span>
      <span className="font-display leading-none text-t1" style={{ fontSize: size, fontWeight: 600 }}>
        {value}{unit && <span style={{ fontSize: size / 2 }}>{unit}</span>}
      </span>
      {sub && <span className="font-mono text-[11px] text-t3" style={{ letterSpacing: "0.06em" }}>{sub}</span>}
    </div>
  );
}

/** 和上一个时间段相比：▲ 上升（good）/ ▼ 下降（bad） */
export function Delta({ v }: { v: number | null | undefined }) {
  if (v === null || v === undefined || !Number.isFinite(v)) return null;
  const up = v >= 0;
  return <span className={up ? "text-good" : "text-bad"}>{up ? "▲" : "▼"} {Math.abs(Math.round(v * 100))}% </span>;
}

export interface Col<T> { key: string; label: string; align?: "right"; sort?: (r: T) => number | string | null; render: (r: T) => ReactNode; width?: string }

/** 表格：不套外框；行高 44，细线分隔；表头字距加宽；数字等宽右对齐；点击表头排序 */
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
    <table className="w-full table-fixed border-collapse text-sm">
      <thead>
        <tr className="border-b border-line2">
          {cols.map((c) => (
            <th key={c.key} style={{ width: c.width }} className={clsx("h-11 px-4 first:pl-0 font-normal", c.align === "right" ? "text-right" : "text-left")}>
              <button disabled={!c.sort} onClick={() => setSort((s) => ({ key: c.key, dir: s?.key === c.key ? (s.dir === 1 ? -1 : 1) : -1 }))}
                className={clsx("inline-flex items-center gap-1 whitespace-nowrap text-[11px] text-t3", c.sort && "hover:text-t1", sort?.key === c.key && "!text-goldtext")}
                style={{ letterSpacing: "0.2em" }}>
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
              className={clsx("h-11 border-b border-line transition-colors duration-fast hover:bg-[color-mix(in_srgb,var(--gold)_6%,transparent)]",
                onClick && "cursor-pointer", expanded === k && "bg-[color-mix(in_srgb,var(--gold)_6%,transparent)]")}>
              {cols.map((c) => (
                <td key={c.key} className={clsx("truncate px-4 first:pl-0", c.align === "right" && "num text-right")}>{c.render(r)}</td>
              ))}
            </tr>,
            expanded === k && renderExpanded ? (
              <tr key={`${k}-x`} className="border-b border-line"><td colSpan={cols.length} className="py-4">{renderExpanded(r)}</td></tr>
            ) : null,
          ];
        })}
      </tbody>
    </table>
  );
}

/** 行内小条：颜色按占比（冷 → 暖） */
export function InlineBar({ v }: { v: number | null }) {
  return (
    <span className="ml-3 inline-block h-1 w-16 bg-[color-mix(in_srgb,var(--text-1)_10%,transparent)] align-middle">
      <span className="block h-full" style={{ width: `${Math.round((v ?? 0) * 100)}%`, background: dataColor(v) }} />
    </span>
  );
}

export function NoPlays({ storyId }: { storyId: string }) {
  const [copied, setCopied] = useState(false);
  const link = typeof window !== "undefined" ? `${window.location.origin}/play/${storyId}?src=link` : "";
  return (
    <EmptyState title="还没有人走进这个故事">
      <button type="button" className="btn-gold h-11 px-6" onClick={async () => {
        try { await navigator.clipboard.writeText(link); setCopied(true); } catch { window.prompt("复制分享链接", link); }
      }}><span className="text-[15px]">{copied ? "已复制分享链接" : "复制分享链接"}</span></button>
    </EmptyState>
  );
}
