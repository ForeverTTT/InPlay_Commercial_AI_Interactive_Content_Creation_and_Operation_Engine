// 播放状态机（工程架构设计 11.7）：纯函数，试玩和正式游玩共用。
// 每个节点：场景描述（旁白）→ 一句句对白 → 选项（或结局）。
import type { DraftSnapshot, PublishedGraph } from "../types";

export interface PNode {
  id: string;
  title: string;
  act_ref?: string | null;
  narration: string;
  lines: { speaker?: string | null; text: string }[];
  character_ids: string[];
  image_url: string | null;
  is_ending: boolean;
  ending_type?: string | null;
}
export interface PEdge { id: string; from: string; to: string; label: string; sort_order: number }
export interface PChar { id: string; name: string; role: string; bio?: string; avatar_url?: string | null }
export interface PlayableGraph {
  story: { title: string; logline?: string; tone?: string; art_style?: string; palette?: string[] };
  characters: PChar[];
  start_node: string;
  nodes: PNode[];
  edges: PEdge[];
}

export type Phase = "title" | "lines" | "choices" | "ending";
export interface Segment { speaker: string | null; text: string; narration?: boolean }
export interface PlayerState { nodeId: string; segIndex: number; phase: Phase; path: string[] }

export function fromPublished(g: PublishedGraph): PlayableGraph {
  return {
    story: g.story as any,
    characters: g.characters as any,
    start_node: g.start_node,
    nodes: g.nodes.map((n: any) => ({ ...n, image_url: n.image_url ?? null })),
    edges: g.edges.map((e: any) => ({ id: e.id, from: e.from, to: e.to, label: e.label, sort_order: e.sort_order ?? 0 })),
  };
}

/** 试玩：由草稿转换（缺图的节点 image_url = null，用画风色块代替） */
export function toPlayable(d: DraftSnapshot): PlayableGraph {
  const start = d.graph.nodes.find((n) => n.is_start) ?? d.graph.nodes[0];
  return {
    story: { title: d.brief?.title ?? d.story.title ?? "", logline: d.brief?.logline ?? "", tone: d.brief?.tone,
      art_style: d.brief?.art_style?.description, palette: d.brief?.art_style?.palette },
    characters: d.characters.map((c) => ({ id: c.id!, name: c.name, role: c.role, bio: c.bio, avatar_url: c.avatar_url })),
    start_node: start?.id ?? "",
    nodes: d.graph.nodes.map((n) => ({ id: n.id, title: n.title, act_ref: n.act_ref, narration: n.narration ?? n.summary ?? "",
      lines: (n.lines ?? []) as any, character_ids: n.character_ids ?? [], image_url: n.image_url ?? null,
      is_ending: !!n.is_ending, ending_type: n.ending_type })),
    edges: d.graph.edges.map((e) => ({ id: e.id, from: e.from_node, to: e.to_node, label: e.label, sort_order: e.sort_order ?? 0 })),
  };
}

export function node(g: PlayableGraph, id: string): PNode | undefined {
  return g.nodes.find((n) => n.id === id);
}

export function segments(n: PNode | undefined): Segment[] {
  if (!n) return [];
  const out: Segment[] = [];
  if (n.narration?.trim()) out.push({ speaker: null, text: n.narration.trim(), narration: true });
  for (const l of n.lines ?? []) if (l.text?.trim()) out.push({ speaker: l.speaker ?? null, text: l.text.trim() });
  if (!out.length) out.push({ speaker: null, text: "……", narration: true });
  return out;
}

export function choices(g: PlayableGraph, nodeId: string): PEdge[] {
  return g.edges.filter((e) => e.from === nodeId).sort((a, b) => a.sort_order - b.sort_order).slice(0, 4);
}

export function start(g: PlayableGraph, from?: string | null): PlayerState {
  const id = from && node(g, from) ? from : g.start_node;
  return { nodeId: id, segIndex: 0, phase: "title", path: [id] };
}

export function begin(s: PlayerState): PlayerState {
  return { ...s, phase: "lines", segIndex: 0 };
}

/** 下一句；读完进入 choices 或 ending */
export function next(g: PlayableGraph, s: PlayerState): PlayerState {
  if (s.phase !== "lines") return s;
  const segs = segments(node(g, s.nodeId));
  if (s.segIndex + 1 < segs.length) return { ...s, segIndex: s.segIndex + 1 };
  const n = node(g, s.nodeId);
  if (n?.is_ending || !choices(g, s.nodeId).length) return { ...s, phase: "ending" };
  return { ...s, phase: "choices" };
}

export function choose(g: PlayableGraph, s: PlayerState, edgeId: string): PlayerState {
  const e = g.edges.find((x) => x.id === edgeId && x.from === s.nodeId);
  if (!e || !node(g, e.to)) return s;
  return { nodeId: e.to, segIndex: 0, phase: "lines", path: [...s.path, e.to] };
}

export function jumpTo(g: PlayableGraph, s: PlayerState, nodeId: string, path?: string[]): PlayerState {
  if (!node(g, nodeId)) return s;
  return { nodeId, segIndex: 0, phase: "lines", path: path ?? [...s.path, nodeId] };
}

/** 下一步可能去的节点的图片：选择时已经预加载（AC-M15-06） */
export function upcomingImages(g: PlayableGraph, nodeId: string): string[] {
  return choices(g, nodeId).map((e) => node(g, e.to)?.image_url).filter(Boolean) as string[];
}
