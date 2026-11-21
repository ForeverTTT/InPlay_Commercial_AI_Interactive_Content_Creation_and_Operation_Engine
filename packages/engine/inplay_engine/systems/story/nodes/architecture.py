"""③ 故事线架构子图的节点（Agent 架构方案 5.1）。

context_builder → plot_planner → graph_builder（按幕循环）→ graph_validator ─(有错误)─▶ graph_repairer → final_check
每一块：增量校验 → 写库 → 推送 node_added / edge_added。
"""
from __future__ import annotations

import logging
import re

from langchain_core.runnables import RunnableConfig

from ....contracts import (
    EdgeAdded,
    EdgeRemoved,
    GraphChunk,
    GraphPatch,
    Limits,
    NodeAdded,
    NodeContent,
    NodeRemoved,
    KGraphChunk,
    KPlotOutline,
    PatchOp,
    PlotOutline,
    SkeletonEdge,
    StoryGraph,
    Validation,
)
from ....deps import EngineDeps, deps_of
from ....ports import PatchResult
from ....tools import graph_rules
from ...common import brief_context, character_card, dumps, in_degree, out_degree
from ...knowledge import story as kstory

log = logging.getLogger("inplay.story")


async def context_builder(state: dict, config: RunnableConfig) -> dict:
    """只挑需要的字段组成上下文包：设定关键字段 + 角色精简卡片。"""
    deps = deps_of(config)
    bible = state["characters"]
    if deps.flags.character_lock:
        chars = dumps([character_card(c) for c in bible.characters])
        char_ids = [c.id for c in bible.characters]
    else:  # 消融：不提供角色设定
        chars, char_ids = "（不提供角色设定，请自由创造人物，但 character_ids 留空）", []
    return {"context": {"brief": brief_context(state["brief"]), "characters": chars, "char_ids": char_ids,
                        "treatment": state.get("treatment") or ""}}


async def plot_planner(state: dict, config: RunnableConfig) -> dict:
    deps = deps_of(config)
    await deps.check_cancelled()
    await deps.progress("plot", "故事线正在构思")
    ctx = state["context"]
    g = deps.generation
    plan = g.planned_per_act()
    kb = deps.knowledge
    msgs, v = deps.prompts.render(
        "story.plot_planner", brief=ctx["brief"], characters=ctx["characters"], treatment=ctx.get("treatment", ""),
        acts=g.acts, plan_text="、".join(f"act{i + 1} = {n}" for i, n in enumerate(plan)),
        scenes_lo=g.scenes[0], scenes_hi=g.scenes[1], endings_lo=g.endings[0], endings_hi=g.endings[1],
        depth_lo=g.depth[0], depth_hi=g.depth[1], knowledge=deps.kb_text("full"))
    outline = await deps.llm.call("strong", KPlotOutline if kb else PlotOutline, msgs, node="story.plot_planner",
                                  prompt_version=v, temperature=0.7,
                                  fake_ctx={"points": [p.ref for p in kb.points] if kb else []})
    acts = outline.acts[: g.acts] or outline.acts
    for i, a in enumerate(acts):
        a.key = f"act{i + 1}"
        # 节点数按作者的场景总数分配到各幕（模型给的数只作参考），保证总规模可控
        a.planned_nodes = plan[i] if len(acts) == len(plan) else max(2, min(10, a.planned_nodes or 4))
    outline.acts = acts
    if kb:  # 每个选中的知识点都要被安排（缺的由代码补上，不再调用模型）
        outline = kstory.fix_plan(outline, kb)
    await deps.store.save_outline(deps.story_id, outline, state.get("brief_version") or 1)
    return {"outline": outline, "act_index": 0, "key_map": {}, "repair_round": 0}


def _num(key: str) -> int:
    m = re.match(r"^n(\d+)", key)
    return int(m.group(1)) if m else 0


def node_depths(graph: StoryGraph) -> dict[str, tuple[int, int]]:
    """每个节点离起点的最少 / 最多步数（有环时只算拓扑序能排到的部分）。"""
    order, _ = graph_rules.topo_order(graph)
    start = next((n.id for n in graph.nodes if n.is_start), None)
    if start is None:
        return {}
    succ: dict[str, list[str]] = {}
    for e in graph.edges:
        succ.setdefault(e.from_node, []).append(e.to_node)
    short: dict[str, int] = {start: 0}
    long: dict[str, int] = {start: 0}
    for u in order:
        if u not in short:
            continue
        for v in succ.get(u, []):
            short[v] = min(short.get(v, 10**9), short[u] + 1)
            long[v] = max(long.get(v, -1), long[u] + 1)
    return {k: (short[k], long[k]) for k in short}


def depth_cap(act_index: int, n_acts: int, hi: int = Limits.DEPTH_RANGE[1]) -> int:
    """这一幕新节点离起点最多几步：最后一幕到结局最多 hi 步（默认 7），前面按比例分（3 幕时是 2 / 4 / 7）。"""
    if act_index >= n_acts - 1:
        return hi
    return max(1, round((act_index + 1) * (hi - 1) / n_acts))


def _describe_existing(graph: StoryGraph) -> tuple[str, str]:
    od = out_degree(graph)
    depths = node_depths(graph)
    rows, pending = [], []
    for n in graph.nodes:
        d = depths.get(n.id)
        step = f"离起点 {d[0]}–{d[1]} 步" if d else "还没连到起点"
        rows.append(f"- {n.key} | {n.title} | {n.act_ref} | {'结局' if n.is_ending else '普通'} | 出边 {od.get(n.id, 0)} | {step}")
        if not n.is_ending and od.get(n.id, 0) < Limits.OUT_DEGREE_MIN:
            pending.append(f"- {n.key}（{n.title}）：现在 {od.get(n.id, 0)} 条出边，还需要 {Limits.OUT_DEGREE_MIN - od.get(n.id, 0)}–{3 - od.get(n.id, 0)} 条")
    return ("\n".join(rows) or "（还没有节点）"), ("\n".join(pending) or "（没有）")


def normalize_chunk(chunk: GraphChunk, act_key: str, is_last: bool, graph: StoryGraph, key_map: dict[str, str],
                    char_ids: list[str]) -> GraphChunk:
    """增量校验前的整理：节点 key 去重、出场角色过滤、边的终点必须在本块里、去掉自环和重复边。"""
    existing_keys = set(key_map) | {n.key for n in graph.nodes}
    chars = set(char_ids)
    rename: dict[str, str] = {}
    used = set(existing_keys)
    nodes = []
    for n in chunk.nodes:
        k = (n.key or "").strip() or f"n{len(used) + 1}"
        if k in used:
            base = k
            i = 2
            while f"{base}_{i}" in used:
                i += 1
            k = f"{base}_{i}"
        rename[n.key] = k
        used.add(k)
        n.key = k
        n.act_ref = act_key
        n.title = (n.title or "未命名").strip()[: Limits.NODE_TITLE_MAX]
        n.character_ids = [c for c in n.character_ids if c in chars]
        if n.is_ending and not n.ending_type:
            n.ending_type = "neutral"
        if not n.is_ending:
            n.ending_type = None
        nodes.append(n)
    chunk_keys = {n.key for n in nodes}
    ending_keys = {n.key for n in nodes if n.is_ending} | {n.key for n in graph.nodes if n.is_ending}
    edges, seen = [], set()
    for e in chunk.edges:
        to_key = rename.get(e.to_key, e.to_key)
        from_key = e.from_key if e.from_key in existing_keys else rename.get(e.from_key, e.from_key)
        if to_key not in chunk_keys:
            continue
        if from_key not in existing_keys and from_key not in chunk_keys:
            continue
        if from_key == to_key or from_key in ending_keys or (from_key, to_key) in seen:
            continue
        seen.add((from_key, to_key))
        e.from_key, e.to_key = from_key, to_key
        e.label = (e.label or "继续").strip()[: Limits.CHOICE_LABEL_MAX]
        edges.append(e)
    return GraphChunk(act_ref=act_key, nodes=nodes, edges=edges)


async def emit_patch(deps: EngineDeps, res: PatchResult) -> None:
    for nid in res.removed_node_ids:
        await deps.emit(NodeRemoved, id=nid, revision=res.revision)
    for eid in res.removed_edge_ids:
        await deps.emit(EdgeRemoved, id=eid, revision=res.revision)
    for n in res.added_nodes:
        await deps.emit(NodeAdded, node=n, revision=res.revision)
    for n in res.updated_nodes:
        await deps.emit(NodeContent, node=n, revision=res.revision)
    for e in res.added_edges:
        await deps.emit(EdgeAdded, edge=e, revision=res.revision)


async def graph_builder(state: dict, config: RunnableConfig) -> dict:
    """按幕分块生成：每次输出一个 GraphChunk，校验、写库后推送。"""
    deps = deps_of(config)
    await deps.check_cancelled()
    outline: PlotOutline = state["outline"]
    i = state["act_index"]
    act = outline.acts[i]
    is_last = i == len(outline.acts) - 1
    graph = await deps.store.load_graph(deps.story_id)
    key_map = state["key_map"]
    for n in graph.nodes:
        key_map.setdefault(n.key, n.id)
    act_names = ["第一幕", "第二幕", "第三幕", "第四幕"]
    await deps.progress("graph", f"{act_names[min(i, 3)]}正在成形", i, len(outline.acts))
    existing, pending = _describe_existing(graph)
    next_index = max([_num(n.key) for n in graph.nodes] + [0]) + 1
    ctx = state["context"]
    g = deps.generation
    # 硬性名额：总上限减去已有节点、再给后面每一幕留出结构上的最少场景数
    reserve = sum(g.act_floor(j) for j in range(i + 1, len(outline.acts)))
    cap = max(1, g.scenes[1] - reserve - len(graph.nodes))
    need = max(g.act_floor(i), g.scenes[0] - len(graph.nodes)) if is_last else g.act_floor(i)
    need = min(need, cap)
    planned = max(need, min(act.planned_nodes, cap))
    msgs, v = deps.prompts.render(
        "story.graph_builder", brief=ctx["brief"], characters=ctx["characters"], outline=dumps(outline),
        act=dumps(act), existing=existing, pending=pending, planned=planned, cap=cap, used=len(graph.nodes),
        scenes_max=g.scenes[1], next_index=next_index,
        is_last=is_last, is_first=(i == 0), endings_min=g.endings[0], endings_max=g.endings[1],
        max_depth=depth_cap(i, len(outline.acts), g.depth[1]), depth_min=g.depth[0],
        depth_max=g.depth[1], choices_lo=g.choices[0], choices_hi=g.choices[1],
        knowledge=bool(deps.knowledge),
        kb_plan=kstory.act_plan_text(outline, act.key, deps.knowledge) if deps.knowledge else "",
    )
    kb = deps.knowledge
    schema = KGraphChunk if kb else GraphChunk
    fake_ctx = {"act_index": i, "act_key": act.key, "characters": ctx["char_ids"],
                "plan": kstory.act_plan_ctx(outline, act.key) if kb else []}
    chunk = await deps.llm.call("strong", schema, msgs, node="story.graph_builder", prompt_version=v,
                                temperature=0.6, fake_ctx=fake_ctx)
    if len(chunk.nodes) < need:
        # 场景太少：带着"还差几个"重做这一幕一次；还少就保留（不硬凑），最后只给警告
        log.info("story %s act %s: %s scenes < %s, retry once", deps.story_id, i + 1, len(chunk.nodes), need)
        retry = msgs + [{"role": "user", "content": f"你只给了 {len(chunk.nodes)} 个节点，这一幕需要 {need}–{cap} 个。"
                                                     "请重新输出这一幕完整的 GraphChunk，其他要求不变。"}]
        again = await deps.llm.call("strong", schema, retry, node="story.graph_builder", prompt_version=v,
                                    temperature=0.6, fake_ctx=fake_ctx)
        if len(again.nodes) > len(chunk.nodes):
            chunk = again
    chunk = normalize_chunk(chunk, act.key, is_last, graph, key_map, ctx["char_ids"])
    if kb:
        chunk = kstory.normalize_chunk(chunk, kb, graph)
    make_start = chunk.nodes[0].key if (i == 0 and chunk.nodes and not any(n.is_start for n in graph.nodes)) else None
    nodes, edges, rev = await deps.store.insert_chunk(deps.story_id, chunk.nodes, chunk.edges, key_map,
                                                      make_start=make_start)
    for n in nodes:
        await deps.emit(NodeAdded, node=n, revision=rev)
    for e in edges:
        await deps.emit(EdgeAdded, edge=e, revision=rev)
    # 硬门：这一幕超出名额（或最后一幕结局太多）就当场裁掉，不等到最后
    graph = await trim_to_budget(deps, key_map, g.scenes[1] - reserve, g.endings[1] if is_last else 10**6, act=act.key)
    inc = graph_rules.validate(graph, ctx["char_ids"], "incremental", settings=g)
    if inc.issues:
        await deps.emit(Validation, report=inc, revision=rev)
    if deps.on_act_built is not None:  # 流水线：前面几幕的场景可以开始写了
        await deps.on_act_built(i + 1)
    return {"act_index": i + 1, "key_map": key_map}


def after_builder(state: dict) -> str:
    return "graph_builder" if state["act_index"] < len(state["outline"].acts) else "graph_validator"


def kb_ids(deps: EngineDeps) -> list[str] | None:
    return [p.id for p in deps.knowledge.points] if deps.knowledge else None


async def apply_knowledge_fixes(deps: EngineDeps, key_map: dict[str, str]) -> StoryGraph:
    """知识库结构规则的代码兜底（不调用模型）：违规指向好结局、填写题出边、没被考查的知识点。"""
    graph = await deps.store.load_graph(deps.story_id)
    ops, node_upd, edge_upd = kstory.fix_structure(graph, deps.knowledge)
    if ops:
        res = await deps.store.apply_patch(deps.story_id, GraphPatch(ops=ops), key_map)
        await emit_patch(deps, res)
    if node_upd or edge_upd:
        live = await deps.store.load_graph(deps.story_id)
        ids_n, ids_e = {n.id for n in live.nodes}, {e.id for e in live.edges}
        nodes, edges, rev = await deps.store.set_knowledge(deps.story_id, [d for d in node_upd if d["id"] in ids_n],
                                                           [d for d in edge_upd if d["id"] in ids_e])
        for n in nodes:
            await deps.emit(NodeContent, node=n, revision=rev)
        for e in edges:
            await deps.emit(EdgeAdded, edge=e, revision=rev)
    return await deps.store.load_graph(deps.story_id) if (ops or node_upd or edge_upd) else graph


async def graph_validator(state: dict, config: RunnableConfig) -> dict:
    deps = deps_of(config)
    if deps.knowledge:  # 代码能修的先修，剩下的再交给修复 Agent，避免白调一次模型
        graph = await apply_knowledge_fixes(deps, state["key_map"])
    else:
        graph = await deps.store.load_graph(deps.story_id)
    report = graph_rules.validate(graph, state["context"]["char_ids"], "full", settings=deps.generation,
                                  strict_scale=True, knowledge=kb_ids(deps))
    await deps.emit(Validation, report=report, revision=graph.revision)
    return {"report": report}


def after_validator(state: dict, *, enabled: bool = True) -> str:
    report = state["report"]
    if not report.ok and state.get("repair_round", 0) < 1:
        return "graph_repairer"
    return "final_check"


async def graph_repairer(state: dict, config: RunnableConfig) -> dict:
    """只根据校验发现的问题输出最小的补丁操作，不重写整张图。"""
    deps = deps_of(config)
    await deps.check_cancelled()
    await deps.progress("repair", "正在修补故事线的结构")
    graph = await deps.store.load_graph(deps.story_id)
    by_id = {n.id: n for n in graph.nodes}
    od, idg = out_degree(graph), in_degree(graph)
    nodes = "\n".join(f"- {n.key} | {n.title} | {n.act_ref} | {'结局' if n.is_ending else '普通'}"
                      f"{' | 起点' if n.is_start else ''} | 入 {idg.get(n.id, 0)} | 出 {od.get(n.id, 0)}" for n in graph.nodes)
    edges = "\n".join(f"- {by_id[e.from_node].key} -> {by_id[e.to_node].key} | {e.label}" for e in graph.edges
                      if e.from_node in by_id and e.to_node in by_id)
    issues = "\n".join(f"- [{i.code}] {by_id[i.target].key + '：' if i.target in by_id else ''}{i.message}"
                       for i in state["report"].issues if i.severity == "error")
    msgs, v = deps.prompts.render("story.repairer", nodes=nodes, edges=edges, issues=issues)
    patch = await deps.llm.call("strong", GraphPatch, msgs, node="story.graph_repairer", prompt_version=v,
                                temperature=0.2, fake_ctx={})
    key_map = state["key_map"]
    for n in graph.nodes:
        key_map[n.key] = n.id
    # 硬门：已经到场景上限时，修复补丁里的新增节点不执行（连到它们的边也会因为找不到终点被跳过）
    room = deps.generation.scenes[1] - len(graph.nodes)
    ops = []
    for op in patch.ops:
        if op.op == "add_node":
            if room <= 0:
                continue
            room -= 1
        ops.append(op)
    patch = GraphPatch(ops=ops)
    res = await deps.store.apply_patch(deps.story_id, patch, key_map)
    await emit_patch(deps, res)
    return {"repair_round": state.get("repair_round", 0) + 1, "key_map": key_map}


def mechanical_ops(graph: StoryGraph) -> list[PatchOp]:
    """代码层面能确定的修复：出边太多、结局有出边、没有出边的非结局节点、没有入边的孤立节点。"""
    ops: list[PatchOp] = []
    od = {}
    by_id = {n.id: n for n in graph.nodes}
    for e in sorted(graph.edges, key=lambda x: x.sort_order):
        src = by_id.get(e.from_node)
        if src is None:
            continue
        if src.is_ending:
            ops.append(PatchOp(op="remove_edge", target_key=e.id))
            continue
        od[e.from_node] = od.get(e.from_node, 0) + 1
        if od[e.from_node] > Limits.OUT_DEGREE_MAX:
            ops.append(PatchOp(op="remove_edge", target_key=e.id))
    idg = in_degree(graph)
    has_out = {e.from_node for e in graph.edges}
    for n in graph.nodes:
        if not n.is_ending and n.id not in has_out and idg.get(n.id, 0) > 0:
            ops.append(PatchOp(op="set_ending", target_key=n.id, ending_type="neutral"))
        elif not n.is_start and idg.get(n.id, 0) == 0:
            ops.append(PatchOp(op="remove_node", target_key=n.id))
    ops += _widen_single_choice(graph, od)
    return ops


def _widen_single_choice(graph: StoryGraph, od: dict[str, int]) -> list[PatchOp]:
    """只有 1 个选项的非结局节点：补一条通往"下一层"节点的边（不成环、不重复），优先选现有去向附近的节点。"""
    start = next((n for n in graph.nodes if n.is_start), None)
    if start is None:
        return []
    succ: dict[str, list[str]] = {}
    for e in graph.edges:
        succ.setdefault(e.from_node, []).append(e.to_node)
    depth = {start.id: 0}
    queue = [start.id]
    while queue:
        cur = queue.pop(0)
        for nxt in succ.get(cur, []):
            if nxt not in depth:
                depth[nxt] = depth[cur] + 1
                queue.append(nxt)
    ops: list[PatchOp] = []
    for n in graph.nodes:
        if n.is_ending or od.get(n.id, 0) != 1 or n.id not in depth:
            continue
        child = succ[n.id][0]
        want = depth.get(child, depth[n.id] + 1)
        cands = [m for m in graph.nodes if m.id not in (n.id, child) and m.id in depth and depth[m.id] > depth[n.id]
                 and not graph_rules.would_create_cycle(graph, n.id, m.id)]
        if not cands:
            # 后面没有更深的节点（例如它已经是最后一层）：连到另一个结局。结局没有出边，一定不会成环
            cands = [m for m in graph.nodes if m.is_ending and m.id not in (n.id, child)]
        if not cands:
            continue
        child_end = next((m.is_ending for m in graph.nodes if m.id == child), False)
        best = min(cands, key=lambda m: (abs(depth[m.id] - want), m.is_ending != child_end, m.key))
        ops.append(PatchOp(op="add_edge", edge=SkeletonEdge(from_key=n.id, to_key=best.id, label="换一条路走")))
    return ops


def trim_ops(graph: StoryGraph, cap: int, endings_max: int, act: str | None = None) -> list[PatchOp]:
    """规模硬裁剪（不调用模型）：结局超过 endings_max 时，多的结局并到同类型的结局；节点超过 cap 时，
    删掉最深、入边最少的普通节点，把指向它的选项改指到它的下一步（下一步一定更深，不会成环）。
    act：只裁这一幕新加的节点（按幕生成时用）。改指后选项不足的节点交给 mechanical_ops 补边。"""
    ops: list[PatchOp] = []
    by_id = {n.id: n for n in graph.nodes}
    succ: dict[str, list[str]] = {}
    for e in graph.edges:
        succ.setdefault(e.from_node, []).append(e.to_node)
    idg = in_degree(graph)
    removed: set[str] = set()

    def drop(victim_id: str, target_id: str) -> None:
        for e in graph.edges:
            if e.to_node == victim_id and e.from_node not in removed:
                ops.append(PatchOp(op="retarget_edge", target_key=e.id, new_to_key=target_id))
                succ.setdefault(e.from_node, []).append(target_id)
        ops.append(PatchOp(op="remove_node", target_key=victim_id))
        removed.add(victim_id)

    endings = [n for n in graph.nodes if n.is_ending and not n.is_gameover and (act is None or n.act_ref == act)]
    if len(endings) > endings_max:
        # 留下的结局尽量覆盖好 / 坏两种，其余按入边多少排
        order = sorted(endings, key=lambda n: (-idg.get(n.id, 0), n.key))
        keep: list = []
        for t in ("good", "bad"):
            first = next((n for n in order if n.ending_type == t), None)
            if first is not None and first not in keep and len(keep) < endings_max:
                keep.append(first)
        keep += [n for n in order if n not in keep][: endings_max - len(keep)]
        for n in order:
            if n not in keep:
                target = next((k for k in keep if k.ending_type == n.ending_type), keep[0])
                drop(n.id, target.id)
    depths = {k: v[1] for k, v in node_depths(graph).items()}
    count = len(graph.nodes) - len(removed)
    cands = sorted((n for n in graph.nodes if not n.is_start and not n.is_ending and n.id not in removed
                    and (act is None or n.act_ref == act)),
                   key=lambda n: (-depths.get(n.id, 0), idg.get(n.id, 0), -_num(n.key)))
    for n in cands:
        if count <= cap:
            break
        nxt = [m for m in succ.get(n.id, []) if m not in removed and m != n.id and m in by_id]
        if not nxt:  # 没有下一步（例如这一幕刚建、出边要等下一幕）：并到同一层的另一个节点
            nxt = [m.id for m in cands if m.id not in removed and m.id != n.id
                   and depths.get(m.id, -1) == depths.get(n.id, -2) and not graph_rules.would_create_cycle(graph, m.id, n.id)]
        if not nxt:
            continue
        drop(n.id, nxt[0])
        count -= 1
    return ops


async def trim_to_budget(deps: EngineDeps, key_map: dict[str, str], cap: int, endings_max: int,
                         act: str | None = None) -> StoryGraph:
    graph = await deps.store.load_graph(deps.story_id)
    ops = trim_ops(graph, cap, endings_max, act)
    if not ops:
        return graph
    log.info("story %s: trimmed to %s scenes (act=%s)", deps.story_id, cap, act)
    res = await deps.store.apply_patch(deps.story_id, GraphPatch(ops=ops), key_map)
    await emit_patch(deps, res)
    return await deps.store.load_graph(deps.story_id)


async def final_check(state: dict, config: RunnableConfig) -> dict:
    deps = deps_of(config)
    char_ids = state["context"]["char_ids"]
    g = deps.generation
    graph = await deps.store.load_graph(deps.story_id)
    report = graph_rules.validate(graph, char_ids, "full", settings=g, strict_scale=True, knowledge=kb_ids(deps))
    for _ in range(3):  # 裁剪、机械修复后可能暴露新的问题（例如删边后出边不足），最多三轮
        if report.ok:
            break
        ops = trim_ops(graph, g.scenes[1], g.endings[1]) + mechanical_ops(graph)
        if ops:
            res = await deps.store.apply_patch(deps.story_id, GraphPatch(ops=ops), state["key_map"])
            await emit_patch(deps, res)
            graph = await deps.store.load_graph(deps.story_id)
        if deps.knowledge:
            graph = await apply_knowledge_fixes(deps, state["key_map"])
        elif not ops:
            break
        new = graph_rules.validate(graph, char_ids, "full", settings=g, strict_scale=True, knowledge=kb_ids(deps))
        if not ops and len(new.issues) >= len(report.issues):
            report = new
            break
        report = new
    await deps.emit(Validation, report=report, revision=graph.revision)
    return {"report": report}
