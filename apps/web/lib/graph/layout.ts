// 自动布局（工程架构设计 11.6）：pos 为空的节点用 dagre（rankdir LR）计算位置；已有 pos 的节点固定。
import dagre from "@dagrejs/dagre";

export const NODE_W = 200;
export const NODE_H = 112;

export interface LNode { id: string; pos?: { x: number; y: number } | null }
export interface LEdge { from_node: string; to_node: string }

export function layout(nodes: LNode[], edges: LEdge[]): Record<string, { x: number; y: number }> {
  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: "LR", nodesep: 44, ranksep: 110, marginx: 40, marginy: 40 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const n of nodes) g.setNode(n.id, { width: NODE_W, height: NODE_H });
  for (const e of edges) if (g.hasNode(e.from_node) && g.hasNode(e.to_node) && e.from_node !== e.to_node) g.setEdge(e.from_node, e.to_node);
  dagre.layout(g);
  const out: Record<string, { x: number; y: number }> = {};
  for (const n of nodes) {
    if (n.pos && Number.isFinite(n.pos.x)) out[n.id] = n.pos;
    else {
      const p = g.node(n.id);
      out[n.id] = { x: (p?.x ?? 0) - NODE_W / 2, y: (p?.y ?? 0) - NODE_H / 2 };
    }
  }
  return out;
}
