"""③ 内容生产子图的节点（Agent 架构方案 5.2）。

按依赖调度：一个节点的所有前驱写完，它就马上开始写（能读到前驱的实际内容），不用等同一层最慢的那个节点。
实测比"一层写完再写下一层"快很多：一层里只要有一个节点被服务商卡住，整层都要等。

ScenePipeline 把写场景提前到建地图的同时进行：一幕建好后，前面各幕里选项已经补齐的节点就定稿了，
定稿且前驱都写完的节点马上开写；地图全部完成（含校验和修复）后，被修复改动过的已写节点重写。
"""
from __future__ import annotations

import asyncio
import logging

from langchain_core.runnables import RunnableConfig
from langgraph.types import Send

from ....contracts import (
    CharacterBible,
    DialogueLine,
    EdgeAdded,
    KSceneContent,
    GraphNode,
    JobError,
    Limits,
    NodeContent,
    SceneContent,
    StoryBrief,
    StoryGraph,
)
from ....deps import EngineDeps, deps_of
from ....errors import QuotaExceeded
from ...common import brief_context, character_card, dumps, out_degree
from ...knowledge import story as kstory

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
    lines_lo, lines_hi = deps.generation.lines_range()
    kb = deps.knowledge
    kvars: dict = {"knowledge": False}
    fake_kb: dict = {}
    if kb:  # 知识库模式：只在本节点知识点的来源段落里检索原文（ToB 技术设计第 4 节）
        query = f"{node.title} {node.summary or ''} {out_labels}"
        vec = (await deps.embedder.embed([query], node="story.scene_query"))[0] if deps.embedder else None
        points, evidence = kstory.evidence_for(kb, graph, node, vec, query)
        kvars = kstory.scene_vars(kb, graph, node, evidence, points)
        fake_kb = kstory.fake_scene_ctx(graph, node, evidence, points)
    # 提示词前半段（规则、设定、全部角色卡、写作要求）对同一个故事的每个场景一字不差，服务商可以命中缓存；
    # 只有"本节点"之后的部分每次不同
    msgs, v = deps.prompts.render(
        "story.scene_writer", brief=brief_context(brief),
        characters=dumps([character_card(c, True) for c in bible.characters]), lines_lo=lines_lo, lines_hi=lines_hi,
        node=dumps(node_info), present=dumps([c.id for c in present]), predecessors=preds_text,
        out_labels=out_labels if not node.is_ending else "（结局，没有选项）", instruction=instruction or "", **kvars,
    )
    scene = await deps.llm.call(
        "mid", KSceneContent if kb else SceneContent, msgs, node="story.scene_writer", prompt_version=v, temperature=0.85,
        fake_ctx={"node": node_info, "characters": [{"id": c.id, "name": c.name} for c in present], **fake_kb},
    )
    scene = _sanitize(scene, node, set(chars))
    if kb:  # 判定、填写题、出局原因在同一次调用里产出；这里只做确定性校验，然后写库
        upd, edge_upd = kstory.apply_scene(kb, graph, node, scene, evidence, points)
        # 只更新还存在的节点和边（生成过程中被删掉的会被跳过）
        _, edges, rev = await deps.store.set_knowledge(deps.story_id, [upd], edge_upd)
        for e in edges:
            await deps.emit(EdgeAdded, edge=e, revision=rev)
    return scene


async def scene_writer(state: dict, config: RunnableConfig) -> dict:
    deps = deps_of(config)
    await deps.check_cancelled()
    graph = await deps.store.load_graph(deps.story_id)
    nid = state["node_id"]
    try:
        scene = await write_scene(deps, state["brief"], state["characters"], graph, nid, state.get("written", {}),
                                  state.get("instruction"))
    except QuotaExceeded:
        raise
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


async def _write_one(deps: EngineDeps, state: dict, nid: str, written: dict, graph: StoryGraph | None = None) -> SceneContent | None:
    graph = graph or await deps.store.load_graph(deps.story_id)
    try:
        scene = await write_scene(deps, state["brief"], state["characters"], graph, nid, written, state.get("instruction"))
    except QuotaExceeded:
        raise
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


class ScenePipeline:
    """边建地图边写场景。用法：deps.on_act_built = pipeline.act_built；建图结束后 await pipeline.finish()。"""

    def __init__(self, deps: EngineDeps, brief: StoryBrief, bible: CharacterBible, instruction: str | None = None):
        self.deps, self.brief, self.bible, self.instruction = deps, brief, bible, instruction
        self.written: dict[str, SceneContent] = {}
        self.signature: dict[str, tuple] = {}   # 写的时候这个节点的入边、选项、标题
        self.started: set[str] = set()
        self.finished: set[str] = set()
        self.tasks: set[asyncio.Task] = set()
        self.built_acts = 0
        self.final = False
        self.error: BaseException | None = None
        self.lock = asyncio.Lock()
        # 地图结构只在"一幕建好"和"建图结束"时变化：缓存起来，写完一个场景后不用再读一遍数据库（数据库在东京，一次往返就要零点几秒）
        self.graph: StoryGraph | None = None
        self._reported = (-1, -1)

    @staticmethod
    def _sig(graph: StoryGraph, nid: str) -> tuple:
        n = next(x for x in graph.nodes if x.id == nid)
        ins = tuple(sorted((e.from_node, e.label) for e in graph.edges if e.to_node == nid))
        outs = tuple(sorted(e.label for e in graph.edges if e.from_node == nid))
        return (n.title, n.summary, n.is_ending, n.ending_type, ins, outs, tuple(n.point_ids))

    def _sealed(self, graph: StoryGraph) -> set[str]:
        """入边和选项都已经确定、可以开写的节点。"""
        if self.final:
            return {n.id for n in graph.nodes}
        lo = self.deps.generation.choices[0]
        od = out_degree(graph)
        acts = sorted({n.act_ref for n in graph.nodes if n.act_ref}, key=lambda a: int(a[3:]) if a[3:].isdigit() else 99)
        done_acts = set(acts[: max(0, self.built_acts - 1)])  # 最新建好的那一幕，节点的选项要等下一幕才补齐
        return {n.id for n in graph.nodes if (n.act_ref in done_acts and od.get(n.id, 0) >= lo)}

    async def _reload(self) -> None:
        self.graph = await self.deps.store.load_graph(self.deps.story_id)

    async def _pump(self) -> None:
        if self.error is not None or self.graph is None:
            return
        async with self.lock:  # 这一段没有 await：只做计算和创建任务
            graph = self.graph
            ids = {n.id for n in graph.nodes}
            preds: dict[str, set[str]] = {i: set() for i in ids}
            for e in graph.edges:
                if e.to_node in ids and e.from_node in ids and e.from_node != e.to_node:
                    preds[e.to_node].add(e.from_node)
            for nid in self._sealed(graph):
                if nid in self.started or not preds[nid] <= self.finished:
                    continue
                self.started.add(nid)
                t = asyncio.create_task(self._write(nid, self._sig(graph, nid)))
                self.tasks.add(t)
                t.add_done_callback(self.tasks.discard)
            report = (len(self.finished & ids), len(ids))
        if report != self._reported:  # 进度只在数字变化时写库、推送
            self._reported = report
            await self.deps.progress("content", "场景正在落笔", *report)

    async def _write(self, nid: str, sig: tuple) -> None:
        try:
            await self.deps.check_cancelled()
            state = {"brief": self.brief, "characters": self.bible, "instruction": self.instruction}
            scene = await _write_one(self.deps, state, nid, dict(self.written), graph=self.graph)
            if scene is not None:
                self.written[nid] = scene
                self.signature[nid] = sig
            self.finished.add(nid)
            await self._pump()
        except BaseException as e:  # 额度用完、取消：记下来，由 act_built / finish 抛出，停掉整个任务
            if self.error is None:
                self.error = e
            raise

    def _raise(self) -> None:
        if self.error is not None:
            for t in list(self.tasks):
                t.cancel()
            raise self.error

    async def act_built(self, n: int) -> None:
        self._raise()
        self.built_acts = n
        await self._reload()
        await self._pump()

    async def _drain(self) -> None:
        while self.tasks:
            await asyncio.gather(*list(self.tasks), return_exceptions=True)
            self._raise()

    async def finish(self) -> dict[str, SceneContent]:
        """地图已经完成：剩下的节点全部开写；被修复改动过（入边、选项、标题变了）的已写节点重写。"""
        self._raise()
        self.final = True
        await self._reload()
        await self._pump()
        await self._drain()
        await self._reload()
        graph = self.graph
        ids = {n.id for n in graph.nodes}
        stale = [nid for nid, sig in self.signature.items() if nid in ids and self._sig(graph, nid) != sig]
        missing = [nid for nid in ids if nid not in self.started]
        if stale or missing:
            log.info("pipeline: rewrite %d changed scenes, write %d new", len(stale), len(missing))
            for nid in stale:
                self.started.discard(nid)
                self.finished.discard(nid)
            await self._pump()
            await self._drain()
        return self.written

    def cancel(self) -> None:
        for t in list(self.tasks):
            t.cancel()
