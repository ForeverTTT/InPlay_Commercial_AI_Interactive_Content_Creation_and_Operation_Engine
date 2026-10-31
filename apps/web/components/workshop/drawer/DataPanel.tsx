"use client";
// 数据视图里点节点或边：抽屉里显示它的数据，底部"在数据看板中查看"
import Link from "next/link";
import { Drawer } from "@/components/ui/Overlay";
import { int, pct, seconds } from "@/lib/format";
import type { MapData } from "@/lib/types";

function Row({ k, v, tone }: { k: string; v: string; tone?: string }) {
  return (
    <div className="flex items-baseline justify-between border-b border-line py-3">
      <span className="text-sm text-t2">{k}</span>
      <span className={`num text-lg ${tone ?? "text-t1"}`}>{v}</span>
    </div>
  );
}

export function DataPanel({ storyId, data, selection, onClose, versionId }:
  { storyId: string; data?: MapData; selection: { kind: "node" | "edge"; id: string } | null; onClose: () => void; versionId?: string | null }) {
  if (!selection || !data?.graph) return null;
  const g = data.graph;
  const vq = versionId ? `&version=${versionId}` : "";
  if (selection.kind === "node") {
    const n = g.nodes.find((x: any) => x.id === selection.id);
    const st = data.nodes[selection.id];
    if (!n) return null;
    return (
      <Drawer open onClose={onClose} title={n.title}
        footer={<Link className="text-sm text-goldtext hover:text-goldhi" href={`/dashboard/${storyId}?tab=nodes&focus=node:${n.id}${vq}`}>在数据看板中查看</Link>}>
        <Row k="到达人数" v={int(st?.players ?? 0)} />
        <Row k="到达次数" v={int(st?.reaches ?? 0)} />
        <Row k="到达率" v={pct(st?.reach_rate ?? null)} />
        <Row k="停留时长中位数" v={seconds(st?.dwell_median_ms ?? null)} />
        <Row k="流失人数" v={int(st?.drops ?? 0)} tone={st?.drops ? "text-ember" : undefined} />
        {n.is_ending && <Row k="结局占比" v={pct(st?.ending_share ?? null)} tone="text-goldtext" />}
      </Drawer>
    );
  }
  const e = g.edges.find((x: any) => x.id === selection.id);
  const st = data.edges[selection.id];
  if (!e) return null;
  const from = g.nodes.find((x: any) => x.id === e.from)?.title;
  const to = g.nodes.find((x: any) => x.id === e.to)?.title;
  return (
    <Drawer open onClose={onClose} title={e.label}
      footer={<Link className="text-sm text-goldtext hover:text-goldhi" href={`/dashboard/${storyId}?tab=edges&focus=edge:${e.id}${vq}`}>在数据看板中查看</Link>}>
      <p className="mb-4 text-sm text-t3">{from} → {to}</p>
      <Row k="选择次数" v={int(st?.choices ?? 0)} />
      <Row k="选择人数" v={int(st?.players ?? 0)} />
      <Row k="起点内占比" v={pct(st?.share_in_node ?? null)} tone="text-goldtext" />
      <Row k="全局占比" v={pct(st?.share_global ?? null)} />
      <Row k="之后的完成率" v={pct(st?.completion_after ?? null)} />
      <Row k="之后流失" v={int(st?.drops_after ?? 0)} tone={st?.drops_after ? "text-ember" : undefined} />
    </Drawer>
  );
}
