"use client";
// 节点卡片 200×112（界面设计 6.3）：外圈柔和光晕（冷青 / 暗金 / ember）、所在幕和序号、衬线标题、出场角色小头像、状态点
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import clsx from "clsx";
import { memo } from "react";
import { ArtPlaceholder, CornerMarks } from "@/components/ui/Decor";
import { ENDING_LABEL } from "@/lib/format";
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
}

const ENDING_TONE: Record<string, string> = { good: "text-moss border-moss", neutral: "text-t2 border-t3", bad: "text-ember border-ember" };

function StatusDot({ n, busy }: { n: GraphNode; busy: boolean }) {
  const st = busy ? "writing" : n.content_status;
  return (
    <span title={st === "ready" ? "内容已写好" : st === "writing" ? "正在落笔" : st === "failed" ? "这一段没能写成" : "内容还没写"}
      className={clsx("h-2 w-2 shrink-0", st === "ready" ? "bg-gold" : st === "failed" ? "bg-ember" : st === "writing" ? "shimmer bg-t3" : "bg-t3")}
      style={{ borderRadius: 9999, opacity: st === "ready" || st === "failed" ? 1 : 0.6 }} />
  );
}

function Card({ data, selected }: { data: StoryNodeData; selected: boolean }) {
  const n = data.node;
  const glow = data.error ? "ember" : selected || n.is_start ? "gold" : "teal";
  const showImage = data.visual;
  const dirty = showImage && (n.image_status === "dirty" || n.image_status === "none" || n.image_status === "failed");
  return (
    <div className="rise" style={{ animationDelay: `${data.delay}ms`, opacity: data.dim ? 0.55 : 1 }}>
      <div className={clsx("node-glow relative overflow-hidden border bg-bg1", glow,
        data.error ? "border-ember" : selected || n.is_start ? "border-gold" : "border-[rgba(111,168,168,0.45)]")}
        style={{ width: NODE_W, height: NODE_H }}>
        {showImage && (
          <div className="absolute inset-0">
            {n.image_url && n.image_status !== "rendering"
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={n.image_url} alt="" className="h-full w-full object-cover opacity-80 fade-in" />
              : <ArtPlaceholder palette={data.palette} seed={n.id} className="h-full w-full" shimmer={n.image_status === "rendering" || !n.image_url} />}
            <div className="absolute inset-0" style={{ background: "linear-gradient(to bottom, rgba(11,13,16,0.55), rgba(11,13,16,0.25) 40%, rgba(11,13,16,0.9))" }} />
          </div>
        )}
        {n.is_ending && <div className={clsx("absolute inset-x-0 top-0 h-[2px]", n.ending_type === "good" ? "bg-moss" : n.ending_type === "bad" ? "bg-ember" : "bg-t3")} />}
        <div className="relative flex h-full flex-col justify-between px-3.5 py-3">
          <div className="flex items-center justify-between gap-2">
            <span className="tag truncate text-[11px]">{data.tag}</span>
            {n.is_ending && (
              <span className={clsx("shrink-0 border px-1.5 text-[10px] leading-[16px] tracking-label", ENDING_TONE[n.ending_type ?? "neutral"])}>
                结局 · {ENDING_LABEL[n.ending_type ?? "neutral"]}
              </span>
            )}
            {dirty && !n.is_ending && n.image_status !== "rendering" && (
              <span className="shrink-0 border border-gold px-1.5 text-[10px] leading-[16px] text-gold">待重绘</span>
            )}
          </div>
          <h4 className="line-clamp-2 font-serif text-base leading-snug text-t1">{n.title}</h4>
          <div className="flex items-center justify-between">
            <div className="flex -space-x-1">
              {data.avatars.slice(0, 4).map((a) => (
                <span key={a.id} title={a.name} className="h-[22px] w-[18px] overflow-hidden border border-line bg-bg2">
                  {a.url
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={a.url} alt={a.name} className="h-full w-full object-cover" />
                    : null}
                </span>
              ))}
            </div>
            <div className="flex items-center gap-2">
              {dirty && n.is_ending && <span className="text-[10px] text-gold">待重绘</span>}
              <StatusDot n={n} busy={data.busy} />
            </div>
          </div>
        </div>
      </div>
      {n.is_start && (
        <span className="absolute -left-7 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center border border-gold font-serif text-[11px] text-gold">序</span>
      )}
      {data.issues > 0 && (
        <span className="num absolute -right-2 -top-2 flex h-[18px] min-w-[18px] items-center justify-center bg-ember px-1 text-[10px] text-t1">{data.issues}</span>
      )}
      <CornerMarks show={selected} inset={-6} size={10} />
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
