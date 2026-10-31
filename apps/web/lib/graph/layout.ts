// 自动布局（工程架构设计 11.6）：pos 为空的节点用 dagre（rankdir LR）计算位置；已有 pos 的节点固定。
import dagre from "@dagrejs/dagre";

export const NODE_W = 200;
export const NODE_H = 112;

export interface LNode { id: string; pos?: { x: number; y: number } | null }
export interface LEdge { from_node: string; to_node: string }

function dagreLayout(nodes: LNode[], edges: LEdge[]) {
  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: "LR", nodesep: 44, ranksep: 110, marginx: 40, marginy: 40 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const n of nodes) g.setNode(n.id, { width: NODE_W, height: NODE_H });
  for (const e of edges) if (g.hasNode(e.from_node) && g.hasNode(e.to_node) && e.from_node !== e.to_node) g.setEdge(e.from_node, e.to_node);
  dagre.layout(g);
  return g;
}

export function layout(nodes: LNode[], edges: LEdge[]): Record<string, { x: number; y: number }> {
  const g = dagreLayout(nodes, edges);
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

/**
 * 按幕整理（界面设计 6.3）：先用 dagre 排出整张图，再把每一幕平移成连续的一段，结局放在最后一段。
 * 幕内保留 dagre 的相对位置，所以分叉关系不变；幕之间留出 140px，背景竖条不会重叠。
 */
export function layoutByAct(nodes: LNode[], edges: LEdge[], groupOf: (id: string) => string, order: string[]): Record<string, { x: number; y: number }> {
  const g = dagreLayout(nodes, edges);
  const raw: Record<string, { x: number; y: number }> = {};
  for (const n of nodes) {
    const p = g.node(n.id);
    raw[n.id] = { x: (p?.x ?? 0) - NODE_W / 2, y: (p?.y ?? 0) - NODE_H / 2 };
  }
  const groups = new Map<string, string[]>();
  for (const n of nodes) (groups.get(groupOf(n.id)) ?? groups.set(groupOf(n.id), []).get(groupOf(n.id))!).push(n.id);
  const keys = [...groups.keys()].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
  const out: Record<string, { x: number; y: number }> = {};
  let cursor = 40;
  for (const k of keys) {
    const ids = groups.get(k)!;
    if (k === "finale") {
      // 结局统一放在最后一列，按原来的上下顺序排开
      ids.sort((a, b) => raw[a].y - raw[b].y);
      ids.forEach((id, i) => { out[id] = { x: cursor, y: 40 + i * (NODE_H + 44) }; });
      cursor += NODE_W + 140;
      continue;
    }
    const xs = ids.map((id) => raw[id].x);
    const min = Math.min(...xs), max = Math.max(...xs);
    for (const id of ids) out[id] = { x: Math.round(raw[id].x - min + cursor), y: Math.round(raw[id].y) };
    cursor += max - min + NODE_W + 140;
  }
  return out;
}
