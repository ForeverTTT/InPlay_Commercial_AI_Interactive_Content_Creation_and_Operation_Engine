// 播放状态机（工程架构设计 11.7）：纯函数，试玩和正式游玩共用。
// 每个节点：场景描述（旁白）→ 一句句对白 → 选项（或结局）。
import type { DraftSnapshot, Interaction, KnowledgePreview, PublishedGraph, SnapshotAssessment, SnapshotCite, SnapshotKnowledge } from "../types";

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
  // 知识库模式（ToB）：普通故事都是空
  points?: string[];
  citations?: SnapshotCite[];
  interaction?: Interaction | null;
  is_gameover?: boolean;
  ending_reason?: string | null;
  ending_citation?: SnapshotCite | null;
}
export interface PEdge {
  id: string; from: string; to: string; label: string; sort_order: number;
  assessment?: SnapshotAssessment | null;
  quote_source?: SnapshotCite | null;
  condition?: "pass" | "fail" | null;
}
export interface PChar { id: string; name: string; role: string; bio?: string; avatar_url?: string | null }
export interface PlayableGraph {
  story: { title: string; logline?: string; tone?: string; art_style?: string; palette?: string[] };
  characters: PChar[];
  start_node: string;
  nodes: PNode[];
  edges: PEdge[];
  knowledge?: SnapshotKnowledge | null;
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
    edges: g.edges.map((e: any) => ({ id: e.id, from: e.from, to: e.to, label: e.label, sort_order: e.sort_order ?? 0,
      assessment: e.assessment ?? null, quote_source: e.quote_source ?? null, condition: e.condition ?? null })),
    knowledge: ((g as any).knowledge ?? null) as SnapshotKnowledge | null,
  };
}

/** 试玩：由草稿转换（缺图的节点 image_url = null，用画风色块代替） */
export function toPlayable(d: DraftSnapshot, kp?: KnowledgePreview | null): PlayableGraph {
  const g = draftPlayable(d);
  if (!kp?.knowledge) return g;
  // 知识库故事：用和发布快照同样的知识点、原文段落，试玩时的判定提示和正式游玩一致
  return {
    ...g,
    knowledge: kp.knowledge,
    nodes: g.nodes.map((n) => ({ ...n, ...(kp.nodes[n.id] ?? {}) })),
    edges: g.edges.map((e) => ({ ...e, ...(kp.edges[e.id] ?? {}) })),
  };
}

function draftPlayable(d: DraftSnapshot): PlayableGraph {
  const start = d.graph.nodes.find((n) => n.is_start) ?? d.graph.nodes[0];
  return {
    story: { title: d.brief?.title ?? d.story.title ?? "", logline: d.brief?.logline ?? "", tone: d.brief?.tone,
      art_style: d.brief?.art_style?.description, palette: d.brief?.art_style?.palette },
    characters: d.characters.map((c) => ({ id: c.id!, name: c.name, role: c.role, bio: c.bio, avatar_url: c.avatar_url })),
    start_node: start?.id ?? "",
    nodes: d.graph.nodes.map((n) => ({ id: n.id, title: n.title, act_ref: n.act_ref, narration: n.narration ?? n.summary ?? "",
      lines: (n.lines ?? []) as any, character_ids: n.character_ids ?? [], image_url: n.image_url ?? null,
      is_ending: !!n.is_ending, ending_type: n.ending_type,
      // 试玩：草稿里引文指向知识库段落 id，这里只显示引文本身（原文段落在发布快照里才有）
      points: (n.point_ids as string[] | undefined) ?? [],
      citations: ((n.citations as any[]) ?? []).map((c) => ({ source: c.chunk_id, quote: c.quote, span: null })),
      interaction: (n.interaction as Interaction | null | undefined) ?? null, is_gameover: !!n.is_gameover,
      ending_reason: n.ending_reason ?? null,
      ending_citation: n.ending_citation ? { source: (n.ending_citation as any).chunk_id, quote: (n.ending_citation as any).quote, span: null } : null })),
    edges: d.graph.edges.map((e) => {
      const a = e.assessment as any;
      return { id: e.id, from: e.from_node, to: e.to_node, label: e.label, sort_order: e.sort_order ?? 0,
        assessment: a?.verdict ? { verdict: a.verdict, point: a.point_id ?? null, rationale: a.rationale ?? "", source: a.chunk_id ?? null } : null,
        quote_source: e.quote_ref ? { source: (e.quote_ref as any).chunk_id, quote: (e.quote_ref as any).quote, span: null } : null,
        condition: (e.condition as "pass" | "fail" | null | undefined) ?? null };
    }),
    knowledge: null,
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

/** 填写题节点：判分后走 condition = pass / fail 的那条出边 */
export function inputEdge(g: PlayableGraph, nodeId: string, passed: boolean): PEdge | undefined {
  return choices(g, nodeId).find((e) => e.condition === (passed ? "pass" : "fail"));
}

/** 结局复盘：本局走过的考查点（判定、理由、出处），数据全部来自快照 */
export interface RecapItem { scene: string; option: string; verdict: string; rationale: string; point: string | null; source: SnapshotCite | null }
export function recap(g: PlayableGraph, path: string[]): RecapItem[] {
  const out: RecapItem[] = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const e = g.edges.find((x) => x.from === path[i] && x.to === path[i + 1]);
    if (!e?.assessment) continue;
    const from = node(g, path[i]);
    const pref = e.assessment.point;
    out.push({ scene: from?.title ?? "", option: e.label, verdict: e.assessment.verdict, rationale: e.assessment.rationale,
      point: pref ? g.knowledge?.points[pref]?.title ?? null : null,
      source: e.assessment.source ? { source: e.assessment.source, quote: "", span: null } : null });
  }
  return out;
}

/** 选项判定提示：判定 + 依据的知识点（编号、标题、说明、硬性规定）+ 可展开的制度原文（直接用原文，不另外总结）。
 * 中性或没有判定的选项返回 null。quote 是最核心的那句原文：硬性规定 → 依据段落 → 原话选项；试玩草稿里没有原文时退回判定理由 */
export interface VerdictNote {
  edgeId: string;
  verdict: "compliant" | "risky" | "violation";
  option: string;
  quote: string;
  where: string | null;
  point: { no?: string; category: string; title: string; summary?: string; must_rule: string | null } | null;
  source: { where: string; text: string; highlight: string | null } | null;
}
export function verdictNote(g: PlayableGraph, edgeId: string, passed?: boolean): VerdictNote | null {
  const e = g.edges.find((x) => x.id === edgeId);
  const a = e?.assessment;
  if (!e || !a) return null;
  let verdict = a.verdict;
  if (e.condition && passed !== undefined) verdict = passed ? "compliant" : "violation";
  if (verdict !== "compliant" && verdict !== "risky" && verdict !== "violation") return null;
  const k = g.knowledge;
  const point = a.point ? k?.points[a.point] : undefined;
  const src = a.source ? k?.sources[a.source] : undefined;
  const quote = point?.must_rule || src?.text || e.quote_source?.quote || a.rationale;
  if (!quote && !point) return null;
  const where = src ? `${src.doc} · ${src.path} · 第 ${src.lines[0]}${src.lines[1] !== src.lines[0] ? `–${src.lines[1]}` : ""} 行` : null;
  // 展开原文时加亮的那一句：硬性规定或原话选项的引文（在段落里找得到才加亮）
  const mark = [point?.must_rule, e.quote_source?.quote].find((x) => x && src?.text.includes(x)) ?? null;
  return {
    edgeId, verdict, option: e.label, quote: quote ?? "", where,
    point: point ? { no: point.no, category: point.category, title: point.title, summary: point.summary, must_rule: point.must_rule } : null,
    source: src && where ? { where, text: src.text, highlight: mark } : null,
  };
}
