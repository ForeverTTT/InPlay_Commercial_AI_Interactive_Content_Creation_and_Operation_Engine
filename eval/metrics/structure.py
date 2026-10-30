"""结构指标：结构正确（自动修复后没有 error）、规模命中（节点 12–20、结局 3–5、深度 4–7）、内容完整、说话人合法。"""
from __future__ import annotations

from inplay_engine.contracts import Limits, StoryGraph
from inplay_engine.tools import graph_rules


def structure_metrics(graph: StoryGraph, char_ids: list[str]) -> dict:
    full = graph_rules.validate(graph, char_ids, "full")
    confirm = graph_rules.validate(graph, char_ids, "confirm")
    errors = [i.code for i in full.issues if i.severity == "error"]
    n_nodes = len(graph.nodes)
    n_end = sum(1 for n in graph.nodes if n.is_ending)
    depth = graph_rules.depth_range(graph)
    lo_n, hi_n = Limits.NODES_RANGE
    lo_e, hi_e = Limits.ENDINGS_RANGE
    lo_d, hi_d = Limits.DEPTH_RANGE
    lines = [l for n in graph.nodes for l in n.lines]
    bad_speakers = sum(1 for l in lines if l.speaker and l.speaker not in set(char_ids))
    return {
        "nodes": n_nodes,
        "endings": n_end,
        "depth": f"{depth[0]}–{depth[1]}" if depth else "—",
        "structure_ok": not errors,
        "errors": errors,
        "confirm_ok": confirm.ok,
        "scale_hit": (lo_n <= n_nodes <= hi_n) and (lo_e <= n_end <= hi_e) and bool(depth) and lo_d <= depth[0] and depth[1] <= hi_d,
        "content_ready": sum(1 for n in graph.nodes if n.content_status == "ready") / n_nodes if n_nodes else 0.0,
        "speaker_ok": 1 - bad_speakers / len(lines) if lines else 1.0,
    }
