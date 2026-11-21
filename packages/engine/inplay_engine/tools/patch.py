"""修复补丁的执行（纯函数，工程架构设计 10.4）。

MemoryStoryStore 直接用它；SqlStoryStore 先用它算出改动后的图，再把差异写进数据库。
"""
from __future__ import annotations

import copy
from collections.abc import Callable

from ..contracts import GraphEdge, GraphNode, GraphPatch, SkeletonNode, StoryGraph
from ..ports import PatchResult
from . import graph_rules


def _resolve(ref: str | None, key_map: dict[str, str], graph: StoryGraph) -> str | None:
    if not ref:
        return None
    if ref in key_map:
        return key_map[ref]
    ids = {n.id for n in graph.nodes}
    if ref in ids:
        return ref
    for n in graph.nodes:
        if n.key == ref:
            return n.id
    return None


def unique_key(key: str, used: set[str]) -> str:
    if key not in used:
        return key
    i = 2
    while f"{key}_{i}" in used:
        i += 1
    return f"{key}_{i}"


def skeleton_to_node(s: SkeletonNode, node_id: str, key: str, chars: set[str]) -> GraphNode:
    # 知识库模式的骨架（KSkeletonNode）：point_refs 在插入前已经换成知识点 id（见 systems/knowledge/story.py）
    gameover = bool(getattr(s, "is_gameover", False))
    is_input = getattr(s, "interaction_kind", "choice") == "input" and not s.is_ending and not gameover
    return GraphNode(id=node_id, key=key, title=s.title[:30], summary=s.summary, act_ref=s.act_ref,
                     beat_ref=s.beat_ref or None, character_ids=[c for c in s.character_ids if c in chars],
                     is_ending=s.is_ending or gameover,
                     ending_type=("bad" if gameover else (s.ending_type or "neutral")) if (s.is_ending or gameover) else None,
                     content_status="empty", image_status="none", source="ai",
                     point_ids=list(getattr(s, "point_refs", []) or []), is_gameover=gameover,
                     interaction={"kind": "input", "prompt": "", "answer_rule": {"match": "keywords", "must_include": [],
                                                                                 "must_not": [], "exact": None},
                                  "locked_by_author": False} if is_input else None)


def edge_extra(e) -> dict:
    """知识库模式的骨架边（KSkeletonEdge）带的判定提示和填写题条件。"""
    out: dict = {}
    hint = getattr(e, "verdict_hint", None)
    if hint:
        out["assessment"] = {"verdict": hint, "point_id": getattr(e, "point_ref", None), "rationale": "",
                             "chunk_id": None, "violates_rule": False, "locked_by_author": False}
    if getattr(e, "condition", None) in ("pass", "fail"):
        out["condition"] = e.condition
    return out


def apply_patch(graph: StoryGraph, patch: GraphPatch, key_map: dict[str, str], new_id: Callable[[], str],
                chars: set[str] | None = None) -> tuple[StoryGraph, PatchResult]:
    g = copy.deepcopy(graph)
    res = PatchResult()
    chars = chars if chars is not None else {c for n in g.nodes for c in n.character_ids}
    used_keys = {n.key for n in g.nodes}
    used_edge_keys = {e.key for e in g.edges}

    def find_edge(spec: str | None):
        if not spec:
            return None
        for e in g.edges:
            if e.key == spec or e.id == spec:
                return e
        if "->" in spec:
            a, b = (s.strip() for s in spec.split("->", 1))
            fa, fb = _resolve(a, key_map, g), _resolve(b, key_map, g)
            for e in g.edges:
                if e.from_node == fa and e.to_node == fb:
                    return e
        return None

    def remove_edge(e: GraphEdge):
        g.edges.remove(e)
        if e in res.added_edges:
            res.added_edges.remove(e)
        else:
            res.removed_edge_ids.append(e.id)

    def add_edge(a: str, b: str, label: str, extra: dict | None = None) -> None:
        if not a or not b or a == b:
            return
        if any(e.from_node == a and e.to_node == b for e in g.edges):
            return
        src = next((n for n in g.nodes if n.id == a), None)
        if src is None or src.is_ending:
            return
        if graph_rules.would_create_cycle(g, a, b):
            return
        k = unique_key(f"x{len(used_edge_keys) + 1}", used_edge_keys)
        used_edge_keys.add(k)
        e = GraphEdge(id=new_id(), key=k, from_node=a, to_node=b, label=label[:40] or "继续",
                      sort_order=sum(1 for x in g.edges if x.from_node == a), **(extra or {}))
        g.edges.append(e)
        res.added_edges.append(e)

    for op in patch.ops:
        if op.op == "add_node" and op.node:
            k = unique_key(op.node.key, used_keys)
            used_keys.add(k)
            n = skeleton_to_node(op.node, new_id(), k, chars)
            key_map[op.node.key] = n.id
            g.nodes.append(n)
            res.added_nodes.append(n)
        elif op.op == "add_edge" and op.edge:
            add_edge(_resolve(op.edge.from_key, key_map, g), _resolve(op.edge.to_key, key_map, g), op.edge.label,
                     edge_extra(op.edge))
        elif op.op == "remove_edge":
            e = find_edge(op.target_key) or (find_edge(f"{op.edge.from_key}->{op.edge.to_key}") if op.edge else None)
            if e:
                remove_edge(e)
        elif op.op == "retarget_edge":
            # 改指向 = 删掉旧边 + 加一条同样文字的新边；新边不合法（重复、成环）就保持原样
            e = find_edge(op.target_key)
            nb = _resolve(op.new_to_key, key_map, g)
            if e and nb and nb != e.from_node and not any(x.from_node == e.from_node and x.to_node == nb for x in g.edges):
                rest = StoryGraph(story_id=g.story_id, nodes=g.nodes, edges=[x for x in g.edges if x is not e])
                if not graph_rules.would_create_cycle(rest, e.from_node, nb):
                    a, label = e.from_node, e.label
                    extra = {k: getattr(e, k) for k in ("assessment", "quote_ref", "condition") if getattr(e, k)}
                    remove_edge(e)
                    add_edge(a, nb, label, extra)
        elif op.op == "set_ending":
            nid = _resolve(op.target_key, key_map, g)
            n = next((x for x in g.nodes if x.id == nid), None)
            if n:
                for e in [e for e in g.edges if e.from_node == n.id]:
                    remove_edge(e)
                n.is_ending = True
                n.ending_type = op.ending_type or "neutral"
                if n not in res.added_nodes and n not in res.updated_nodes:
                    res.updated_nodes.append(n)
        elif op.op == "remove_node":
            nid = _resolve(op.target_key, key_map, g)
            n = next((x for x in g.nodes if x.id == nid), None)
            if n and not n.is_start:
                for e in [e for e in g.edges if n.id in (e.from_node, e.to_node)]:
                    remove_edge(e)
                g.nodes.remove(n)
                if n in res.added_nodes:
                    res.added_nodes.remove(n)
                else:
                    res.removed_node_ids.append(n.id)
                    if n in res.updated_nodes:
                        res.updated_nodes.remove(n)
    return g, res
