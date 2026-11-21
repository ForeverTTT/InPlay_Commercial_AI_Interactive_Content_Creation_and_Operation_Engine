"use client";
// 校验条（界面设计 6.3）：一直在底部。左边是问题（ember）和"定位"，再加结构提示（最长路线超过 7 步时提醒，不阻止确认）；
// 右边是场景数、结局数和保存状态
import clsx from "clsx";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useMemo, useState } from "react";
import { useStudio } from "@/lib/store/studio";
import { focusOn } from "./map/StoryMap";

const DEPTH_HINT = 7; // 默认值；实际按这个故事的生成参数（最长路线）

/** 从起点到任一结局的最长路线（选择次数） */
function longestPath(nodes: Record<string, { id: string; is_start?: boolean; is_ending?: boolean }>, edges: { from_node: string; to_node: string }[]): number {
  const out = new Map<string, string[]>();
  for (const e of edges) (out.get(e.from_node) ?? out.set(e.from_node, []).get(e.from_node)!).push(e.to_node);
  const memo = new Map<string, number>();
  const visiting = new Set<string>();
  const go = (id: string): number => {
    if (memo.has(id)) return memo.get(id)!;
    if (visiting.has(id)) return 0; // 有环时由图规则报错，这里不死循环
    visiting.add(id);
    const next = out.get(id) ?? [];
    const v = next.length ? 1 + Math.max(...next.map(go)) : 0;
    visiting.delete(id);
    memo.set(id, v);
    return v;
  };
  const start = Object.values(nodes).find((n) => n.is_start);
  return start ? go(start.id) : 0;
}

export function ValidationBar({ mode, generating = false }: { mode: "full" | "confirm"; generating?: boolean }) {
  const s = useStudio();
  const [open, setOpen] = useState(false);
  const report = useMemo(() => s.report(mode), [s.nodes, s.edges, s.characters, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const depth = useMemo(() => longestPath(s.nodes, Object.values(s.edges)), [s.nodes, s.edges]);
  const depthHint = (s.detail?.settings?.depth as number[] | undefined)?.[1] ?? DEPTH_HINT;
  const errors = report.issues.filter((i) => i.severity === "error");
  const warns = report.issues.filter((i) => i.severity === "warn");
  const list = [...errors, ...warns];
  const kindOf = (id: string): "node" | "edge" | null => (s.nodes[id] ? "node" : s.edges[id] ? "edge" : null);
  const shown = open ? list : list.slice(0, 1);
  const nodes = Object.values(s.nodes);
  // 出局结局（知识库模式）不占结局名额，单独计数
  const endings = nodes.filter((n) => n.is_ending && !n.is_gameover).length;
  const outs = nodes.filter((n) => n.is_gameover).length;
  if (generating) {
    // 生成中不报结构问题（还没建完的幕自然缺选项），等生成结束再检查
    const written = nodes.filter((n) => n.content_status === "ready").length;
    return (
      <div role="status" className="absolute inset-x-0 bottom-0 z-20 flex h-14 items-center justify-between gap-6 border-t border-line bg-bg0 px-6 text-[13px]">
        <span className="text-t2">故事线正在生成：每建好一幕，就开始写这一幕的场景；全部完成后再检查结构</span>
        <span className="font-mono text-[11px] text-t3" style={{ letterSpacing: "0.12em" }}>
          {nodes.length} SCENES · {written} WRITTEN · {endings} ENDINGS{outs ? ` · ${outs} GAME OVER` : ""}
        </span>
      </div>
    );
  }
  return (
    <div role="status" className="absolute inset-x-0 bottom-0 z-20 border-t border-line bg-bg0 px-6">
      {open && list.length > 1 && (
        <ul className="m-0 max-h-[180px] list-none space-y-1.5 overflow-y-auto border-b border-line p-0 py-3">
          {list.map((i, k) => {
            const kind = i.target ? kindOf(i.target) : null;
            return (
              <li key={`${i.code}-${i.target}-${k}`} className="flex items-center gap-3 text-[13px]">
                <span className={i.severity === "error" ? "text-t1" : "text-t3"}>{i.message}</span>
                {kind && <button onClick={() => focusOn(kind, i.target!)} className="shrink-0 text-goldtext hover:text-goldhi">定位</button>}
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex h-14 items-center justify-between gap-6 text-[13px]" style={{ fontWeight: 400 }}>
        <div className="flex min-w-0 items-center gap-4">
          {list.length > 0 ? (
            <>
              <span className={clsx("flex shrink-0 items-center gap-2 font-mono text-[11px]", errors.length ? "text-bad" : "text-t3")} style={{ letterSpacing: "0.12em" }}>
                <span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ background: errors.length ? "var(--ember)" : "var(--text-3)", boxShadow: errors.length ? "0 0 8px var(--ember)" : undefined }} />
                {errors.length ? `${errors.length} ISSUE${errors.length > 1 ? "S" : ""}` : `${warns.length} NOTE${warns.length > 1 ? "S" : ""}`}
              </span>
              {!open && shown.map((i, k) => {
                const kind = i.target ? kindOf(i.target) : null;
                return (
                  <span key={k} className="flex min-w-0 items-center gap-3">
                    <span className="truncate text-t2">{i.message}</span>
                    {kind && <button onClick={() => focusOn(kind, i.target!)} className="shrink-0 text-goldtext hover:text-goldhi">定位</button>}
                  </span>
                );
              })}
              {list.length > 1 && (
                <button onClick={() => setOpen((v) => !v)} className="flex shrink-0 items-center gap-1 text-xs text-t3 hover:text-t1">
                  {open ? <>收起 <ChevronDown size={14} strokeWidth={1.5} /></> : <>全部 {list.length} 条 <ChevronUp size={14} strokeWidth={1.5} /></>}
                </button>
              )}
              <span aria-hidden className="h-4 w-px shrink-0 bg-line2" />
            </>
          ) : (
            <span className="flex shrink-0 items-center gap-2 font-mono text-[11px] text-good" style={{ letterSpacing: "0.12em" }}>
              <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-moss" style={{ boxShadow: "0 0 8px var(--moss)" }} />结构没有问题
            </span>
          )}
          {depth > depthHint ? (
            <span className="flex shrink-0 items-center gap-2 text-goldtext">
              <span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ boxShadow: "inset 0 0 0 1px var(--gold)" }} />
              最长路线 {depth} 步，建议不超过 {depthHint} 步
            </span>
          ) : depth > 0 ? <span className="shrink-0 text-t3">最长路线 {depth} 步</span> : null}
        </div>
        <span className="shrink-0 font-mono text-[11px] text-t3" style={{ letterSpacing: "0.1em" }}>
          {nodes.length} SCENES · {endings} ENDINGS{outs ? ` · ${outs} GAME OVER` : ""} · AUTOSAVED
        </span>
      </div>
    </div>
  );
}
