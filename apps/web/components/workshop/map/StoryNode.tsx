"use client";
// 节点卡片 200×112（界面设计 6.3）：主题色细框 + 同色柔光（冷青 / 暗金 / ember）、等宽场次标签、宋体标题、出场角色小头像、状态点。
// 选中时卡片下方展开选项和去向（玻璃浮层）；悬停 400ms 预览这一幕的第一句
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import clsx from "clsx";
import { memo, useEffect, useRef, useState } from "react";
import { ArtPlaceholder, CornerMarks } from "@/components/ui/Decor";
import { roman } from "@/lib/format";
import { NODE_H, NODE_W } from "@/lib/graph/layout";
import type { GraphNode } from "@/lib/types";

export interface StoryNodeData extends Record<string, unknown> {
  node: GraphNode;
  tag: string;
  avatars: { id: string; name: string; url?: string | null }[];
  issues: number;
  error: boolean;
  visual: boolean;
  palette?: string[];
  delay: number;
  busy: boolean;
  dim: boolean;
  choices?: { id: string; label: string; to: string }[];
  speakers?: Record<string, { name: string; url?: string | null }>;
}

const ENDING_TONE: Record<string, string> = { good: "text-good", neutral: "text-t2", bad: "text-bad" };
const ENDING_EN: Record<string, string> = { good: "GOOD", neutral: "OPEN", bad: "BAD" };

function StatusDot({ n, busy }: { n: GraphNode; busy: boolean }) {
  const st = busy ? "writing" : n.content_status;
  const c = st === "ready" ? "var(--gold)" : st === "failed" ? "var(--ember)" : "var(--text-4)";
  return (
    <span title={st === "ready" ? "内容已写好" : st === "writing" ? "正在落笔" : st === "failed" ? "这一段没能写成" : "内容还没写"}
      className={clsx("h-1.5 w-1.5 shrink-0 rounded-full", st === "writing" && "shimmer")}
      style={{ background: c, boxShadow: st === "ready" || st === "failed" ? `0 0 6px ${c}` : undefined }} />
  );
}

/** 悬停预览：这一幕的第一句（对白优先，没有就用旁白） */
function Peek({ n, speakers }: { n: GraphNode; speakers?: StoryNodeData["speakers"] }) {
  const line = (n.lines ?? []).find((l) => l.text?.trim());
  const who = line?.speaker ? speakers?.[line.speaker] : undefined;
  const text = line?.text?.trim() || n.narration?.trim() || n.summary?.trim() || "这一幕还没有内容";
  return (
    <div role="tooltip" className="glass pointer-events-none absolute bottom-[calc(100%+12px)] left-0 z-10 flex w-[252px] flex-col gap-2.5 px-4 py-3.5 fade-in"
      style={{ animationDuration: "160ms" }}>
      <span className="font-mono text-[10px] text-t3" style={{ letterSpacing: "0.16em" }}>PREVIEW · {n.title}</span>
      <span className="flex items-start gap-2.5">
        {who?.url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={who.url} alt="" className="photo h-8 w-[26px] shrink-0 object-cover" style={{ boxShadow: "0 0 0 1px var(--line-2)" }} />
        )}
        <span className="text-[13px] leading-[1.7] text-t2">
          {who && <span className="block font-serif text-xs text-goldtext" style={{ fontWeight: 700, letterSpacing: "0.1em" }}>{who.name}</span>}
          <span className="line-clamp-3">{text}</span>
        </span>
      </span>
      <span className="font-mono text-[10px] text-t3" style={{ letterSpacing: "0.08em" }}>单击编辑 · 右键从这一幕试玩</span>
    </div>
  );
}

function Card({ data, selected }: { data: StoryNodeData; selected: boolean }) {
  const n = data.node;
  // 知识库模式：出局结局红色描边
  const glow = data.error || n.is_gameover ? "ember" : selected || n.is_start ? "gold" : "teal";
  const showImage = data.visual;
  const dirty = showImage && (n.image_status === "dirty" || n.image_status === "none" || n.image_status === "failed");
  const [peek, setPeek] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return (
    <div className="rise relative" style={{ animationDelay: `${data.delay}ms`, opacity: data.dim ? 0.55 : 1 }}
      onMouseEnter={() => { timer.current = setTimeout(() => setPeek(true), 400); }}
      onMouseLeave={() => { if (timer.current) clearTimeout(timer.current); setPeek(false); }}>
      <div className={clsx("node-glow relative overflow-hidden", glow, selected ? "bg-bg2" : "bg-bg1")} style={{ width: NODE_W, height: NODE_H }}>
        {showImage && (
          <div className="absolute inset-0">
            {n.image_url && n.image_status !== "rendering"
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={n.image_url} alt="" className="photo h-full w-full object-cover opacity-80 fade-in" />
              : <ArtPlaceholder palette={data.palette} seed={n.id} className="h-full w-full" shimmer={n.image_status === "rendering" || !n.image_url} />}
            <div className="absolute inset-0" style={{ background: "linear-gradient(to bottom, rgba(var(--scrim-rgb),0.55), rgba(var(--scrim-rgb),0.25) 40%, rgba(var(--scrim-rgb),0.9))" }} />
          </div>
        )}
        {n.is_ending && <div className={clsx("absolute inset-x-0 top-0 h-[2px]", n.ending_type === "good" ? "bg-moss" : n.ending_type === "bad" ? "bg-ember" : "bg-t3")} />}
        <div className="relative flex h-full flex-col justify-between px-3.5 py-3">
          <div className="flex items-center justify-between gap-2">
            <span className={clsx("truncate font-mono text-[10px]", selected ? "text-goldtext" : "text-t3")} style={{ letterSpacing: "0.16em" }}>{data.tag}</span>
            {n.is_ending && (
              <span className={clsx("shrink-0 font-mono text-[10px]", n.is_gameover ? "text-bad" : ENDING_TONE[n.ending_type ?? "neutral"])} style={{ letterSpacing: "0.16em" }}>
                {n.is_gameover ? "OUT · 出局" : ENDING_EN[n.ending_type ?? "neutral"]}
              </span>
            )}
            {dirty && !n.is_ending && n.image_status !== "rendering" && (
              <span className="shrink-0 font-mono text-[10px] text-goldtext" style={{ letterSpacing: "0.1em" }}>待重绘</span>
            )}
          </div>
          <h4 className="line-clamp-2 font-serif text-[15px] leading-snug text-t1" style={{ fontWeight: selected ? 900 : 700 }}>{n.title}</h4>
          <div className="flex items-center justify-between">
            <div className="flex gap-0.5">
              {data.avatars.slice(0, 4).map((a) => (
                <span key={a.id} title={a.name} className="h-5 w-4 overflow-hidden bg-bg0" style={{ boxShadow: "0 0 0 1px var(--line-2)" }}>
                  {a.url
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={a.url} alt={a.name} className="photo h-full w-full object-cover" />
                    : <span className="flex h-full w-full items-center justify-center font-serif text-[9px] text-t2" style={{ fontWeight: 700 }}>{a.name.slice(0, 1)}</span>}
                </span>
              ))}
            </div>
            <div className="flex items-center gap-2">
              {!!n.point_ids?.length && <span title="考查的知识点" className="border border-gold px-1 font-mono text-[9px] text-goldtext">知识点 {n.point_ids.length}</span>}
              {n.interaction && <span title="填写题" className="border border-line-2 px-1 font-mono text-[9px] text-t2">填写</span>}
              {dirty && n.is_ending && <span className="font-mono text-[10px] text-goldtext">待重绘</span>}
              <StatusDot n={n} busy={data.busy} />
            </div>
          </div>
        </div>
      </div>
      {n.is_start && (
        <span className="absolute -left-7 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center font-serif text-[11px] text-goldtext"
          style={{ boxShadow: "0 0 0 1px var(--gold)", fontWeight: 700 }}>序</span>
      )}
      {data.issues > 0 && (
        <span className="num absolute -right-2 -top-2 flex h-[18px] min-w-[18px] items-center justify-center bg-ember px-1 text-[10px] text-white"
          style={{ boxShadow: "0 0 10px var(--ember)" }}>{data.issues}</span>
      )}
      <CornerMarks show={selected} inset={-6} size={10} color="var(--gold-text)" />
      {peek && !selected && <Peek n={n} speakers={data.speakers} />}
      {selected && !!data.choices?.length && (
        <ol aria-label={`「${n.title}」的选项`} className="glass absolute left-0 top-[calc(100%+10px)] z-10 m-0 w-[212px] list-none py-1.5 text-xs fade-in"
          style={{ animationDuration: "200ms", fontWeight: 400 }}>
          {data.choices.map((c, i) => (
            <li key={c.id} className={clsx(i > 0 && "border-t border-line")}>
              <div className="flex gap-2 px-3 pt-1.5 text-t1">
                <span className="font-display text-goldtext" style={{ fontWeight: 700 }}>{roman(i + 1)}</span>
                <span className="min-w-0 flex-1 truncate">{c.label}</span>
              </div>
              <div className="truncate px-3 pb-1.5 pl-7 font-mono text-[10px] text-t3">→ {c.to}</div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export const StoryNode = memo(function StoryNode({ data, selected }: NodeProps<Node<StoryNodeData, "story">>) {
  return (
    <>
      <Handle type="target" position={Position.Left} />
      <Card data={data} selected={!!selected} />
      {!data.node.is_ending && <Handle type="source" position={Position.Right} />}
    </>
  );
});

/** 幕的背景竖条（界面设计 6.3）：在节点下面，不能点；顶部标 ACT I 第一幕 / FINALE */
export const ActBand = memo(function ActBand({ data }: NodeProps<Node<{ en: string; zh: string; w: number; h: number; alt: boolean }, "band">>) {
  return (
    <div style={{ width: data.w, height: data.h, background: data.alt ? "color-mix(in srgb, var(--bg-1) 70%, transparent)" : "transparent",
      borderLeft: "1px solid var(--line)", borderRight: data.alt ? "1px solid var(--line)" : undefined }}>
      <div className="flex items-baseline gap-3 px-10 pt-5">
        <span className="font-display text-[13px] text-goldtext" style={{ fontWeight: 700 }}>{data.en}</span>
        <span className="text-xs text-t3" style={{ letterSpacing: "0.2em" }}>{data.zh}</span>
      </div>
    </div>
  );
});
