"""故事生成里的知识库逻辑（ToB 技术设计第 5–7 节）。只在 deps.knowledge 不为空时被调用。

- 规划：knowledge_plan 补齐（每个知识点都被安排）；
- 按幕建图：知识点短编号 → id、出局结局、填写题节点、选项的判定提示；
- 场景写作：检索原文（第 4 节）→ 提示词变量 → 校验引文 / 原话选项 / 判定 / 填写题 / 出局原因（第 6.1、6.2 节）；
- 代码兜底：违规选项指向好结局、知识点没被考查、填写题出边（第 6.3 节）。
"""
from __future__ import annotations

import logging

from ...contracts import (
    GraphChunk,
    GraphEdge,
    GraphNode,
    KnowledgePlanItem,
    KPlotOutline,
    KPoint,
    KSceneContent,
    PatchOp,
    StoryGraph,
    StoryKnowledge,
)
from .checks import best_sentence, fix_verdict, verify_quote
from .retrieval import Evidence, retrieve

log = logging.getLogger("inplay.knowledge")

VERDICT_CN = {"compliant": "合规", "risky": "有风险", "violation": "违规", "neutral": "中性"}


# —— 规划 ——
def fix_plan(outline: KPlotOutline, kb: StoryKnowledge) -> KPlotOutline:
    """每个选中的知识点都要被安排；编号不对的去掉；缺的放进安排最少的幕（默认：有硬性规定 → 出局，否则升级）。"""
    acts = [a.key for a in outline.acts] or ["act1"]
    refs = kb.by_ref()
    items: list[KnowledgePlanItem] = []
    seen: set[str] = set()
    for it in outline.knowledge_plan:
        it.point_refs = [r for r in dict.fromkeys(it.point_refs) if r in refs and r not in seen]
        if not it.point_refs:
            continue
        if it.act not in acts:
            it.act = acts[min(len(items), len(acts) - 1)]
        seen.update(it.point_refs)
        items.append(it)
    for p in kb.points:
        if p.ref in seen:
            continue
        load = {a: sum(len(i.point_refs) for i in items if i.act == a) for a in acts}
        act = min(acts, key=lambda a: (load[a], acts.index(a)))
        items.append(KnowledgePlanItem(act=act, point_refs=[p.ref], probe="choice",
                                       on_wrong="gameover" if p.must_rule else "escalate"))
        seen.add(p.ref)
    outline.knowledge_plan = items
    return outline


def act_plan_text(outline, act_key: str, kb: StoryKnowledge) -> str:
    refs = kb.by_ref()
    rows = []
    for it in getattr(outline, "knowledge_plan", []):
        if it.act != act_key:
            continue
        for r in it.point_refs:
            p = refs[r]
            rule = f"｜硬性规定：{p.must_rule}" if p.must_rule else ""
            rows.append(f"- {r} {p.title}：{p.summary}{rule}｜考查方式：{'填写回答' if it.probe == 'input' else '选项'}"
                        f"｜选错后：{'直接出局' if it.on_wrong == 'gameover' else '进入更难收拾的情节'}")
    return "\n".join(rows) or "（这一幕没有安排考查的知识点，可以铺垫情节）"


def act_plan_ctx(outline, act_key: str) -> list[dict]:
    return [it.model_dump() for it in getattr(outline, "knowledge_plan", []) if it.act == act_key]


# —— 按幕建图 ——
def normalize_chunk(chunk: GraphChunk, kb: StoryKnowledge, graph: StoryGraph) -> GraphChunk:
    """知识点编号 → id（只能取本故事选中的）；出局结局一定是坏结局；填写题只能是普通节点；
    选项条件只给填写题节点；指向出局结局的选项默认判为违规。"""
    refs = kb.by_ref()
    input_keys = {n.key for n in graph.nodes if n.interaction}
    gameover_keys = {n.key for n in graph.nodes if n.is_gameover}
    for n in chunk.nodes:
        n.point_refs = [refs[r].id for r in dict.fromkeys(getattr(n, "point_refs", []) or []) if r in refs]
        if getattr(n, "is_gameover", False):
            n.is_ending, n.ending_type = True, "bad"
            gameover_keys.add(n.key)
        if getattr(n, "interaction_kind", "choice") == "input":
            if n.is_ending:
                n.interaction_kind = "choice"
            else:
                input_keys.add(n.key)
    chunk.edges = [e for e in chunk.edges if e.from_key not in gameover_keys]  # 出局结局没有出边
    for e in chunk.edges:
        pr = getattr(e, "point_ref", None)
        e.point_ref = refs[pr].id if pr in refs else None
        if e.from_key not in input_keys:
            e.condition = None
        if e.to_key in gameover_keys and getattr(e, "verdict_hint", None) in (None, "compliant", "neutral"):
            e.verdict_hint = "violation"
    return chunk


# —— 场景写作 ——
def node_points(kb: StoryKnowledge, graph: StoryGraph, node: GraphNode) -> list[KPoint]:
    by_id = kb.by_id()
    ids = list(node.point_ids)
    if not ids:  # 出局结局 / 没有标知识点的节点：用入边判定里的知识点
        ids = [e.assessment["point_id"] for e in graph.edges
               if e.to_node == node.id and e.assessment and e.assessment.get("point_id")]
    return [by_id[i] for i in dict.fromkeys(ids) if i in by_id]


def options_of(graph: StoryGraph, node: GraphNode) -> list[GraphEdge]:
    return sorted((e for e in graph.edges if e.from_node == node.id), key=lambda e: e.sort_order)


def scene_vars(kb: StoryKnowledge, graph: StoryGraph, node: GraphNode, evidence: Evidence,
               points: list[KPoint]) -> dict:
    """场景写作提示词里"本节点"之后追加的知识库部分（静态前缀不变，便于缓存）。"""
    by_id = kb.by_id()
    rows = []
    for i, e in enumerate(options_of(graph, node), 1):
        a = e.assessment or {}
        hint = ""
        if a.get("verdict"):
            p = by_id.get(a.get("point_id") or "")
            hint = f"（建议判定：{VERDICT_CN.get(a['verdict'], a['verdict'])}{'，考查 ' + p.ref if p else ''}）"
        cond = {"pass": "（填写正确时走这条）", "fail": "（填写错误时走这条）"}.get(e.condition or "", "")
        rows.append(f"- o{i}：「{e.label}」{hint}{cond}")
    pts = []
    for p in points:
        rule = f"；硬性规定：{p.must_rule}" if p.must_rule else ""
        pts.append(f"- {p.ref} {p.title}：{p.summary}{rule}")
    return {"knowledge": True, "kb_points": "\n".join(pts) or "（无）", "kb_evidence": evidence.text or "（无）",
            "kb_options": "\n".join(rows) or "（结局，没有选项）", "kb_input": bool(node.interaction),
            "kb_gameover": node.is_gameover}


def fake_scene_ctx(graph: StoryGraph, node: GraphNode, evidence: Evidence, points: list[KPoint]) -> dict:
    return {"evidence": [{"label": k, "text": c.text} for k, c in evidence.labels.items()],
            "options": [{"ref": f"o{i}", "verdict": (e.assessment or {}).get("verdict"), "condition": e.condition}
                        for i, e in enumerate(options_of(graph, node), 1)],
            "points": [{"ref": p.ref, "title": p.title, "must_rule": p.must_rule} for p in points],
            "input": bool(node.interaction), "gameover": node.is_gameover}


def evidence_for(kb: StoryKnowledge, graph: StoryGraph, node: GraphNode, query_vec, query: str):
    points = node_points(kb, graph, node)
    return points, retrieve(kb, points, query_vec, query)


def _cite(evidence: Evidence, chunk_label: str | None, quote: str | None) -> dict | None:
    c = evidence.labels.get(chunk_label or "")
    if c is None or not quote:
        return None
    span = verify_quote(quote, c)
    return {"chunk_id": c.id, "quote": quote.strip(), "span": span} if span else None


def _fallback_cite(kb: StoryKnowledge, points: list[KPoint]) -> dict | None:
    """没有合格引文时：取知识点代表段落里和规定最接近的一句（一定是原文，不额外调用模型）。"""
    for p in points:
        c = kb.chunks.get(p.chunk_ids[0]) if p.chunk_ids else None
        if c is not None:
            text, span = best_sentence(p.must_rule, c)
            if text:
                return {"chunk_id": c.id, "quote": text, "span": span}
    return None


def apply_scene(kb: StoryKnowledge, graph: StoryGraph, node: GraphNode, scene: KSceneContent, evidence: Evidence,
                points: list[KPoint]) -> tuple[dict, list[dict]]:
    """把模型输出的短编号换成 id 并逐条校验；返回 (节点更新, 出边更新)。作者锁定的判定和填写题保持原值。"""
    refs, by_id = kb.by_ref(), kb.by_id()
    cites, seen = [], set()
    for c in scene.citations[:3]:
        got = _cite(evidence, c.chunk, c.quote)
        if got and got["chunk_id"] + got["quote"] not in seen:
            seen.add(got["chunk_id"] + got["quote"])
            cites.append(got)
    if not cites and points:
        fb = _fallback_cite(kb, points)
        if fb:
            cites.append(fb)
    upd: dict = {"id": node.id, "citations": cites}
    # 填写题
    if node.interaction and not node.interaction.get("locked_by_author"):
        it = scene.interaction
        groups = [[w.strip() for w in g if w and w.strip()] for g in (it.must_include if it else [])]
        groups = [g for g in groups if g][:4]
        match = it.match if it else "keywords"
        exact = (it.exact or "").strip() if it else ""
        if match == "exact" and not exact:
            match = "keywords"
        if match == "keywords" and not groups:  # 模型没给要点：用知识点标题兜底
            groups = [[p.title[:6]] for p in points[:2]] or [["申报"]]
        upd["interaction"] = {"kind": "input",
                              "prompt": (it.prompt.strip() if it and it.prompt else "") or "写下你会怎么做",
                              "answer_rule": {"match": match, "must_include": groups if match == "keywords" else [],
                                              "must_not": [w.strip() for w in (it.must_not if it else []) if w.strip()][:6],
                                              "exact": exact or None},
                              "locked_by_author": False}
    # 出局结局：原因 + 原文出处
    if node.is_gameover:
        rule = next((p.must_rule for p in points if p.must_rule), None)
        reason = (scene.ending_reason or "").strip() or (f"你违反了规定：{rule}" if rule else "这一步违反了公司制度，培训到此结束。")
        cite = None
        if scene.ending_citation:
            cite = _cite(evidence, scene.ending_citation.chunk, scene.ending_citation.quote)
        upd["ending_reason"] = reason[:200]
        upd["ending_citation"] = cite or _fallback_cite(kb, points) or (cites[0] if cites else None)
    # 出边：判定、原话出处
    opts = options_of(graph, node)
    outs = {f"o{i}": e for i, e in enumerate(opts, 1)}
    by_edge = {}
    for a in scene.assessments:
        e = outs.get(a.option)
        if e is not None and e.id not in by_edge:
            by_edge[e.id] = a
    edge_upd = []
    for e in opts:
        old = e.assessment or {}
        d: dict = {"id": e.id}
        a = by_edge.get(e.id)
        if old.get("locked_by_author"):
            pass  # 作者锁定：保留
        elif a is not None:
            p = refs.get(a.point_ref or "") or by_id.get(old.get("point_id") or "") or (points[0] if points else None)
            verdict, rationale = fix_verdict(a.verdict, a.violates_rule, p.must_rule if p else None, a.rationale.strip())
            if e.condition == "pass":
                verdict = "compliant"
            elif e.condition == "fail":
                verdict = "violation"
            if not rationale and verdict == "violation" and p and p.must_rule:
                rationale = f"违反规定：{p.must_rule}"
            cite = _cite(evidence, a.quote_chunk, a.quote) if a.quote_chunk else None
            src = (p.chunk_ids[0] if p and p.chunk_ids else None)
            d["assessment"] = {"verdict": verdict, "point_id": p.id if p else None, "rationale": rationale[:200],
                               "chunk_id": cite["chunk_id"] if cite else src, "violates_rule": bool(a.violates_rule),
                               "locked_by_author": False}
            d["quote_ref"] = cite
        elif e.condition in ("pass", "fail") and not old:
            p = points[0] if points else None
            d["assessment"] = {"verdict": "compliant" if e.condition == "pass" else "violation",
                               "point_id": p.id if p else None, "rationale": "", "chunk_id": None,
                               "violates_rule": e.condition == "fail", "locked_by_author": False}
        if len(d) > 1:
            edge_upd.append(d)
    return upd, edge_upd


# —— 代码兜底（第 6.3 节）——
def fix_structure(graph: StoryGraph, kb: StoryKnowledge) -> tuple[list[PatchOp], list[dict], list[dict]]:
    """返回 (补丁, 节点更新, 出边更新)：
    - 违规选项指向好结局 → 改指到出局结局或坏结局；
    - 填写题出边不是恰好 pass / fail 两条 → 有两条就补上条件，否则改回普通选项；
    - 知识点没被考查 → 挑一个还没考查知识点的普通节点，把它的两条出边标成考查这个知识点（合规 / 违规）。"""
    ops: list[PatchOp] = []
    node_upd: dict[str, dict] = {}
    edge_upd: dict[str, dict] = {}
    by_id = {n.id: n for n in graph.nodes}
    bad_ends = [n for n in graph.nodes if n.is_gameover] + [n for n in graph.nodes if n.is_ending and n.ending_type == "bad"
                                                            and not n.is_gameover]
    for e in graph.edges:
        to = by_id.get(e.to_node)
        if to and to.is_ending and to.ending_type == "good" and (e.assessment or {}).get("verdict") == "violation":
            pid = e.assessment.get("point_id")
            target = next((n for n in bad_ends if pid and pid in n.point_ids), bad_ends[0] if bad_ends else None)
            if target is not None:
                ops.append(PatchOp(op="retarget_edge", target_key=e.id, new_to_key=target.id))
    outs: dict[str, list[GraphEdge]] = {}
    for e in sorted(graph.edges, key=lambda x: x.sort_order):
        outs.setdefault(e.from_node, []).append(e)
    for n in graph.nodes:
        if not n.interaction or n.is_ending:
            continue
        es = outs.get(n.id, [])
        conds = sorted(e.condition or "" for e in es)
        if conds == ["fail", "pass"]:
            continue
        if len(es) == 2:
            for e, c in zip(es, ("pass", "fail")):
                edge_upd.setdefault(e.id, {"id": e.id})["condition"] = c
        else:
            node_upd.setdefault(n.id, {"id": n.id})["interaction"] = None
            for e in es:
                if e.condition:
                    edge_upd.setdefault(e.id, {"id": e.id})["condition"] = None
    covered = {n_pid for n in graph.nodes for n_pid in n.point_ids}
    assessed = {(e.assessment or {}).get("point_id") for e in graph.edges} | \
               {pid for n in graph.nodes if n.interaction for pid in n.point_ids}
    free = [n for n in graph.nodes if not n.is_ending and not n.is_start and not n.point_ids and not n.interaction
            and len(outs.get(n.id, [])) >= 2] + \
           [n for n in graph.nodes if not n.is_ending and n.is_start and not n.point_ids and len(outs.get(n.id, [])) >= 2]
    for p in kb.points:
        if p.id in covered and p.id in assessed:
            continue
        host = next((n for n in graph.nodes if p.id in n.point_ids and not n.is_ending and len(outs.get(n.id, [])) >= 2),
                    None) or (free.pop(0) if free else None)
        if host is None:
            continue
        ids = list(dict.fromkeys([*host.point_ids, *node_upd.get(host.id, {}).get("point_ids", []), p.id]))
        node_upd.setdefault(host.id, {"id": host.id})["point_ids"] = ids
        es = outs.get(host.id, [])
        good_first = sorted(es, key=lambda e: (by_id[e.to_node].is_ending and by_id[e.to_node].ending_type == "good") * -1)
        for e, v in zip(good_first, ("compliant", "violation")):
            to = by_id.get(e.to_node)
            if v == "violation" and to is not None and to.is_ending and to.ending_type == "good":
                v = "risky"
            edge_upd.setdefault(e.id, {"id": e.id})["assessment"] = {
                "verdict": v, "point_id": p.id, "rationale": f"违反规定：{p.must_rule}" if v == "violation" and p.must_rule else "",
                "chunk_id": p.chunk_ids[0] if p.chunk_ids else None, "violates_rule": v == "violation",
                "locked_by_author": False}
    return ops, list(node_upd.values()), list(edge_upd.values())
