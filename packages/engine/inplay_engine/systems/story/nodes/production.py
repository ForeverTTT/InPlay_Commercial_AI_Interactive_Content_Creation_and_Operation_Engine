"""③ 内容生产子图的节点（Agent 架构方案 5.2）。

按依赖调度：一个节点的所有前驱写完，它就马上开始写（能读到前驱的实际内容），不用等同一层最慢的那个节点。
实测比"一层写完再写下一层"快很多：一层里只要有一个节点被服务商卡住，整层都要等。
"""
from __future__ import annotations

import asyncio
import logging

from langchain_core.runnables import RunnableConfig
from langgraph.types import Send

from ....contracts import (
    CharacterBible,
    DialogueLine,
    GraphNode,
    JobError,
    Limits,
    NodeContent,
    SceneContent,
    StoryBrief,
    StoryGraph,
)
from ....deps import EngineDeps, deps_of
from ...common import brief_context, character_card, dumps

log = logging.getLogger("inplay.story")


def topo_layers(graph: StoryGraph) -> list[list[str]]:
    ids = [n.id for n in graph.nodes]
    preds: dict[str, set[str]] = {i: set() for i in ids}
    for e in graph.edges:
        if e.to_node in preds and e.from_node in preds and e.from_node != e.to_node:
            preds[e.to_node].add(e.from_node)
    level: dict[str, int] = {}
    remaining = set(ids)
    cur = 0
    while remaining:
        layer = [i for i in remaining if not (preds[i] & remaining)]
        if not layer:  # 有环：剩下的放在最后一层
            layer = list(remaining)
        for i in layer:
            level[i] = cur
        remaining -= set(layer)
        cur += 1
    layers: dict[int, list[str]] = {}
    for i in ids:
        layers.setdefault(level[i], []).append(i)
    return [layers[k] for k in sorted(layers)]


async def topo_planner(state: dict, config: RunnableConfig) -> dict:
    deps = deps_of(config)
    graph = await deps.store.load_graph(deps.story_id)
    only = state.get("only_ids")
    layers = [[i for i in layer if not only or i in only] for layer in topo_layers(graph)]
    layers = [l for l in layers if l]
    total = sum(len(l) for l in layers)
    await deps.progress("content", "场景正在落笔", 0, total)
    return {"layers": layers, "layer_index": 0, "written": {}, "done_count": 0, "total": total}


def fan_out_layer(state: dict):
    i = state["layer_index"]
    layers = state["layers"]
    if i >= len(layers):
        return "production_done"
    return [Send("scene_writer", {**{k: state[k] for k in ("brief", "characters")}, "node_id": nid,
                                  "written": state.get("written", {}), "instruction": state.get("instruction")})
            for nid in layers[i]]


def _sanitize(scene: SceneContent, node: GraphNode, char_ids: set[str]) -> SceneContent:
    scene.node_id = node.id
    scene.narration = (scene.narration or "").strip()[: Limits.NARRATION_MAX]
    lines = []
    for l in scene.lines[: Limits.LINES_PER_NODE_MAX]:
        text = (l.text or "").strip()[: Limits.LINE_TEXT_MAX]
        if text:
            lines.append(DialogueLine(speaker=l.speaker if l.speaker in char_ids else None, text=text))
    scene.lines = lines
    scene.visual_brief.characters_present = [c for c in scene.visual_brief.characters_present if c in char_ids][:4]
    if node.is_ending:
        scene.choice_setup = ""
    return scene


async def write_scene(deps: EngineDeps, brief: StoryBrief, bible: CharacterBible, graph: StoryGraph, node_id: str,
                      written: dict, instruction: str | None = None) -> SceneContent | None:
    by_id = {n.id: n for n in graph.nodes}
    node = by_id.get(node_id)
    if node is None:  # 节点在生成过程中被删掉了
        return None
    chars = bible.by_id()
    present_ids = list(node.character_ids) or [c.id for c in bible.characters[:1]]
    present = [chars[c] for c in present_ids if c in chars]
    preds = []
    for e in graph.edges:
        if e.to_node == node_id and e.from_node in by_id:
            p = by_id[e.from_node]
            prev = written.get(p.id)
            text = (prev.narration if prev else p.narration) or ""
            preds.append(f"- 「{p.title}」：{p.summary or ''}（{text[:120]}）→ 玩家选了「{e.label}」")
    preds_text = "\n".join(preds) or "这是故事的开头，玩家刚刚进入故事。"
    out_labels = "、".join(f"「{e.label}」" for e in graph.edges if e.from_node == node_id) or "（无）"
    node_info = {"id": node.id, "title": node.title, "summary": node.summary, "act": node.act_ref,
                 "is_start": node.is_start, "is_ending": node.is_ending, "ending_type": node.ending_type}
    msgs, v = deps.prompts.render(
        "story.scene_writer", brief=brief_context(brief), characters=dumps([character_card(c, True) for c in present]),
        node=dumps(node_info), predecessors=preds_text, out_labels=out_labels, is_ending=node.is_ending,
        ending_type=node.ending_type or "", instruction=instruction or "",
    )
    scene = await deps.llm.call(
        "mid", SceneContent, msgs, node="story.scene_writer", prompt_version=v, temperature=0.85,
        fake_ctx={"node": node_info, "characters": [{"id": c.id, "name": c.name} for c in present]},
    )
    return _sanitize(scene, node, set(chars))


async def scene_writer(state: dict, config: RunnableConfig) -> dict:
    deps = deps_of(config)
    await deps.check_cancelled()
    graph = await deps.store.load_graph(deps.story_id)
    nid = state["node_id"]
    try:
        scene = await write_scene(deps, state["brief"], state["characters"], graph, nid, state.get("written", {}),
                                  state.get("instruction"))
    except Exception as e:
        log.warning("scene_writer failed for %s: %s", nid, e)
        if any(n.id == nid for n in graph.nodes):
            node, rev = await deps.store.set_node_content(nid, None, "failed")
            await deps.emit(NodeContent, node=node, revision=rev)
            await deps.emit(JobError, code="scene_failed", message=f"「{node.title}」这一段没能写成：{e}", target=nid)
        return {"written": {}}
    if scene is None:
        return {"written": {}}
    node, rev = await deps.store.set_node_content(nid, scene, "ready")
    await deps.emit(NodeContent, node=node, revision=rev)
    return {"written": {nid: scene}}


async def _write_one(deps: EngineDeps, state: dict, nid: str, written: dict) -> SceneContent | None:
    graph = await deps.store.load_graph(deps.story_id)
    try:
        scene = await write_scene(deps, state["brief"], state["characters"], graph, nid, written, state.get("instruction"))
    except Exception as e:  # noqa: BLE001  单个节点失败不影响其他节点
        log.warning("scene_writer failed for %s: %s", nid, e)
        if any(n.id == nid for n in graph.nodes):
            node, rev = await deps.store.set_node_content(nid, None, "failed")
            await deps.emit(NodeContent, node=node, revision=rev)
            await deps.emit(JobError, code="scene_failed", message=f"「{node.title}」这一段没能写成：{e}", target=nid)
        return None
    if scene is None:
        return None
    node, rev = await deps.store.set_node_content(nid, scene, "ready")
    await deps.emit(NodeContent, node=node, revision=rev)
    return scene


async def dag_writer(state: dict, config: RunnableConfig) -> dict:
    """按依赖并发写场景：前驱都写完（或失败）就开始；并发数由模型调用的信号量控制。"""
    deps = deps_of(config)
    todo = [nid for layer in state["layers"] for nid in layer]
    want = set(todo)
    graph = await deps.store.load_graph(deps.story_id)
    preds: dict[str, set[str]] = {nid: set() for nid in todo}
    for e in graph.edges:
        if e.to_node in want and e.from_node in want and e.from_node != e.to_node:
            preds[e.to_node].add(e.from_node)
    written: dict[str, SceneContent] = {}
    finished: set[str] = set()
    started: set[str] = set()
    total = state.get("total", len(todo))
    running: dict[asyncio.Task, str] = {}

    def launch_ready() -> None:
        for nid in todo:
            if nid not in started and preds[nid] <= finished:
                started.add(nid)
                running[asyncio.create_task(_write_one(deps, state, nid, dict(written)))] = nid

    launch_ready()
    if not running and len(started) < len(todo):  # 有环（不应该出现）：剩下的直接并发写
        for nid in todo:
            if nid not in started:
                started.add(nid)
                running[asyncio.create_task(_write_one(deps, state, nid, dict(written)))] = nid
    try:
        while running:
            await deps.check_cancelled()
            done, _ = await asyncio.wait(list(running), return_when=asyncio.FIRST_COMPLETED)
            for t in done:
                nid = running.pop(t)
                scene = t.result()
                if scene is not None:
                    written[nid] = scene
                finished.add(nid)
            await deps.progress("content", "场景正在落笔", len(finished), total)
            launch_ready()
    finally:
        for t in running:
            t.cancel()
    return {"written": written}


async def layer_done(state: dict, config: RunnableConfig) -> dict:
    deps = deps_of(config)
    i = state["layer_index"]
    done = sum(len(l) for l in state["layers"][: i + 1])
    await deps.progress("content", "场景正在落笔", done, state.get("total", done))
    return {"layer_index": i + 1}


async def production_done(state: dict, config: RunnableConfig) -> dict:
    return {}
