// 故事地图规则（工程架构设计第 6 节）。和 packages/engine/inplay_engine/tools/graph_rules.py 是同一套规则，
// 用 packages/story-schema/fixtures/graphs 里的共享用例测试，(code, severity, target) 集合必须一致。
import { LIMITS } from "@inplay/story-schema";

export type Mode = "incremental" | "full" | "confirm" | "publish";

export interface RuleNode {
  id: string;
  title: string;
  is_start?: boolean;
  is_ending?: boolean;
  lines?: { speaker?: string | null; text: string }[];
  character_ids?: string[];
  content_status?: string;
  image_status?: string;
  image_url?: string | null;
}
export interface RuleEdge {
  id: string;
  from_node: string;
  to_node: string;
  label: string;
}
export interface DraftGraph {
  nodes: RuleNode[];
  edges: RuleEdge[];
}
export interface RuleIssue {
  code: string;
  severity: "error" | "warn";
  target: string | null;
  message: string;
}
export interface Report {
  ok: boolean;
  issues: RuleIssue[];
}

function validEdges(g: DraftGraph): RuleEdge[] {
  const seen = new Set<string>();
  const out: RuleEdge[] = [];
  for (const e of g.edges) {
    if (e.from_node === e.to_node) continue;
    const k = `${e.from_node}>${e.to_node}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(e);
  }
  return out;
}

function successors(g: DraftGraph): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const e of validEdges(g)) {
    if (!m.has(e.from_node)) m.set(e.from_node, []);
    m.get(e.from_node)!.push(e.to_node);
  }
  return m;
}

export function topoOrder(g: DraftGraph): { order: string[]; rest: Set<string> } {
  const ids = g.nodes.map((n) => n.id);
  const idset = new Set(ids);
  const indeg = new Map(ids.map((i) => [i, 0]));
  const succ = new Map<string, string[]>();
  for (const e of validEdges(g)) {
    if (!idset.has(e.from_node) || !idset.has(e.to_node)) continue;
    if (!succ.has(e.from_node)) succ.set(e.from_node, []);
    succ.get(e.from_node)!.push(e.to_node);
    indeg.set(e.to_node, (indeg.get(e.to_node) ?? 0) + 1);
  }
  const q = ids.filter((i) => indeg.get(i) === 0);
  const order: string[] = [];
  while (q.length) {
    const u = q.shift()!;
    order.push(u);
    for (const v of succ.get(u) ?? []) {
      indeg.set(v, indeg.get(v)! - 1);
      if (indeg.get(v) === 0) q.push(v);
    }
  }
  const done = new Set(order);
  return { order, rest: new Set(ids.filter((i) => !done.has(i))) };
}

export function wouldCreateCycle(g: DraftGraph, from: string, to: string): boolean {
  if (from === to) return true;
  const succ = successors(g);
  const seen = new Set([to]);
  const q = [to];
  while (q.length) {
    const u = q.shift()!;
    if (u === from) return true;
    for (const v of succ.get(u) ?? [])
      if (!seen.has(v)) {
        seen.add(v);
        q.push(v);
      }
  }
  return false;
}

export function reachableFromStart(g: DraftGraph): Set<string> {
  const starts = g.nodes.filter((n) => n.is_start).map((n) => n.id);
  if (starts.length !== 1) return new Set();
  const succ = successors(g);
  const seen = new Set(starts);
  const q = [...starts];
  while (q.length) {
    const u = q.shift()!;
    for (const v of succ.get(u) ?? [])
      if (!seen.has(v)) {
        seen.add(v);
        q.push(v);
      }
  }
  return seen;
}

export function depthRange(g: DraftGraph): [number, number] | null {
  const { order, rest } = topoOrder(g);
  if (rest.size) return null;
  const starts = g.nodes.filter((n) => n.is_start).map((n) => n.id);
  if (starts.length !== 1) return null;
  const endings = new Set(g.nodes.filter((n) => n.is_ending).map((n) => n.id));
  const succ = successors(g);
  const INF = 1e9;
  const short = new Map(order.map((i) => [i, INF]));
  const long = new Map(order.map((i) => [i, -INF]));
  short.set(starts[0], 0);
  long.set(starts[0], 0);
  for (const u of order) {
    if (short.get(u) === INF) continue;
    for (const v of succ.get(u) ?? []) {
      short.set(v, Math.min(short.get(v)!, short.get(u)! + 1));
      long.set(v, Math.max(long.get(v)!, long.get(u)! + 1));
    }
  }
  const reached = [...endings].filter((e) => (short.get(e) ?? INF) !== INF);
  if (!reached.length) return null;
  return [Math.min(...reached.map((e) => short.get(e)!)), Math.max(...reached.map((e) => long.get(e)!))];
}

/** 规模警告的范围：作者在高级设置 / 故事线参数里定的（和服务端 graph_rules 一致）；不给就用系统默认值 */
export type Scale = { scenes: number[]; endings: number[]; depth: number[] };

export function validate(g: DraftGraph, characters: Iterable<string>, mode: Mode, scale?: Scale): Report {
  const chars = new Set(characters);
  const nodes = new Map(g.nodes.map((n) => [n.id, n]));
  const title = (id: string) => nodes.get(id)?.title ?? id;
  const issues: RuleIssue[] = [];
  const add = (code: string, target: string | null, message: string, severity: "error" | "warn" = "error") =>
    issues.push({ code, severity, target, message });

  const seen = new Set<string>();
  for (const e of g.edges) {
    if (e.from_node === e.to_node) {
      add("self_loop", e.id, `选项「${e.label}」指回了「${title(e.from_node)}」自己`);
      continue;
    }
    const k = `${e.from_node}>${e.to_node}`;
    if (seen.has(k)) add("duplicate_edge", e.id, `「${title(e.from_node)}」到「${title(e.to_node)}」之间已经有一个选项了`);
    seen.add(k);
  }
  const { rest } = topoOrder(g);
  if (rest.size) {
    const names = [...rest].map(title).sort().slice(0, 4).join("、");
    add("cycle", null, `故事地图里出现了循环：${names} 互相指向，玩家会绕不出去`);
  }
  for (const n of g.nodes) {
    if ((n.lines ?? []).some((l) => l.speaker != null && !chars.has(l.speaker)))
      add("unknown_speaker", n.id, `「${n.title}」的对白里有不存在的说话人`);
    if ((n.character_ids ?? []).some((c) => !chars.has(c))) add("unknown_character", n.id, `「${n.title}」的出场角色里有不存在的角色`);
  }

  if (mode !== "incremental") {
    const starts = g.nodes.filter((n) => n.is_start);
    if (!starts.length) add("no_start", null, "还没有设定故事的起点");
    else if (starts.length > 1) add("multi_start", null, "故事只能有一个起点");
    const od = new Map<string, number>();
    for (const e of validEdges(g)) od.set(e.from_node, (od.get(e.from_node) ?? 0) + 1);
    const endings = g.nodes.filter((n) => n.is_ending);
    for (const n of g.nodes) {
      const d = od.get(n.id) ?? 0;
      if (n.is_ending) {
        if (d > 0) add("ending_has_out_edges", n.id, `结局「${n.title}」不能再有选项`);
      } else if (d === 0) add("dead_end", n.id, `「${n.title}」没有任何选项，也不是结局，玩家会卡在这里`);
      else if (d < LIMITS.OUT_DEGREE_MIN) add("out_degree_low", n.id, `「${n.title}」只有 ${d} 个选项，至少需要 ${LIMITS.OUT_DEGREE_MIN} 个`);
      else if (d > LIMITS.OUT_DEGREE_MAX) add("out_degree_high", n.id, `「${n.title}」有 ${d} 个选项，最多 ${LIMITS.OUT_DEGREE_MAX} 个`);
    }
    if (endings.length < LIMITS.ENDINGS_MIN_ERROR)
      add("too_few_endings", null, `至少需要 ${LIMITS.ENDINGS_MIN_ERROR} 个结局，现在有 ${endings.length} 个`);
    if (starts.length === 1) {
      const reach = reachableFromStart(g);
      for (const n of g.nodes) if (!reach.has(n.id)) add("unreachable", n.id, `从起点走不到「${n.title}」`);
    }
    const [nlo, nhi] = scale?.scenes ?? LIMITS.NODES_RANGE;
    if (g.nodes.length < nlo || g.nodes.length > nhi)
      add("node_count_range", null, `建议 ${nlo}–${nhi} 个节点，现在有 ${g.nodes.length} 个`, "warn");
    const [elo, ehi] = scale?.endings ?? LIMITS.ENDINGS_RANGE;
    if (endings.length < elo || endings.length > ehi)
      add("ending_count_range", null, `建议 ${elo}–${ehi} 个结局，现在有 ${endings.length} 个`, "warn");
    const dr = depthRange(g);
    const [dlo, dhi] = scale?.depth ?? LIMITS.DEPTH_RANGE;
    if (dr && (dr[0] < dlo || dr[1] > dhi))
      add("depth_range", null, `建议从起点到结局走 ${dlo}–${dhi} 步，现在是 ${dr[0]}–${dr[1]} 步`, "warn");
  }
  if (mode === "confirm" || mode === "publish")
    for (const n of g.nodes) if (n.content_status !== "ready") add("empty_content", n.id, `「${n.title}」的内容还没写好`);
  if (mode === "publish")
    for (const n of g.nodes) {
      if (n.image_status === "dirty") add("image_dirty", n.id, `「${n.title}」的内容改过了，画面需要重绘`);
      else if (n.image_status !== "ready" || !n.image_url) add("missing_image", n.id, `「${n.title}」还没有画面`);
    }
  return { ok: !issues.some((i) => i.severity === "error"), issues };
}
