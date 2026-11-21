"""每种生成任务运行哪个图（工程架构设计 10.5）。

每个阶段是一次独立的运行：启动时从存储读最新的产物和草稿，结束时写回；不用 interrupt 长时间挂起。
"""
from __future__ import annotations

import logging

from ..contracts import CharacterProfile, StageChanged, Validation
from ..deps import EngineDeps
from ..systems.characters.graph import build_avatar_graph, build_complete_graph
from ..systems.characters.graph import build_graph as build_characters
from ..systems.characters.nodes import generate_avatar, write_treatment
from ..systems.common import RejectedIdea
from ..systems.intent.graph import build_graph as build_intent
from ..systems.story.architecture import build_graph as build_architecture
from ..systems.story.mini_graphs import build_fill_graph
from ..systems.story.nodes.production import ScenePipeline
from ..systems.visual.graph import build_graph as build_visual
from ..tools import graph_rules

log = logging.getLogger("inplay.runs")


def _config(deps: EngineDeps) -> dict:
    return {"configurable": {"deps": deps}, "recursion_limit": 400}


async def _advance(deps: EngineDeps, stage: str) -> None:
    if await deps.store.advance_stage(deps.story_id, stage):
        await deps.emit(StageChanged, stage=stage)


async def _brief(deps: EngineDeps):
    loaded = await deps.store.load_brief(deps.story_id)
    if loaded is None:
        raise RuntimeError("故事还没有设定")
    return loaded


async def run_intent_characters(deps: EngineDeps, params: dict) -> None:
    """① + ②；params.only == "characters" 时沿用已有的 StoryBrief，只跑 ②。"""
    if params.get("only") == "characters":
        _, brief = await _brief(deps)
        await deps.store.clear_characters(deps.story_id)
    else:
        idea = await deps.store.load_idea(deps.story_id)
        out = await build_intent().ainvoke({"idea": idea}, _config(deps))
        if out.get("rejected"):
            raise RejectedIdea(out["rejected"].reasons)
        brief = out["brief"]
    await build_characters().ainvoke({"brief": brief}, _config(deps))
    await _advance(deps, "characters")


async def run_storyline(deps: EngineDeps, params: dict) -> None:
    """③：故事线架构和场景写作同时进行（ScenePipeline）：一幕建好，前面几幕的场景就开始写；
    建图（含校验、修复）完成后写完剩下的场景，并重写被修复改动过的场景。规划按作者确认过的文字版故事来。"""
    version, brief = await _brief(deps)
    bible = await deps.store.load_characters(deps.story_id)
    treatment = await deps.store.load_treatment(deps.story_id)
    await deps.store.clear_graph(deps.story_id)
    pipeline = ScenePipeline(deps, brief, bible)
    deps.on_act_built = pipeline.act_built
    try:
        await build_architecture().ainvoke(
            {"brief": brief, "brief_version": version, "characters": bible, "validate": deps.flags.graph_validator,
             "treatment": treatment or ""},
            _config(deps))
        await pipeline.finish()
    except BaseException:
        pipeline.cancel()
        raise
    finally:
        deps.on_act_built = None
    graph = await deps.store.load_graph(deps.story_id)
    report = graph_rules.validate(graph, [c.id for c in bible.characters], "full", settings=deps.generation,
                                  knowledge=[p.id for p in deps.knowledge.points] if deps.knowledge else None)
    await deps.emit(Validation, report=report, revision=graph.revision)
    await _advance(deps, "storyline")


async def _maybe_rendered(deps: EngineDeps) -> None:
    graph = await deps.store.load_graph(deps.story_id)
    if graph.nodes and all(n.image_status == "ready" for n in graph.nodes):
        await _advance(deps, "rendered")


async def run_visual(deps: EngineDeps, params: dict) -> None:
    """④：只处理待重绘的节点；第一次全部完成时 stage 进入 rendered。"""
    _, brief = await _brief(deps)
    bible = await deps.store.load_characters(deps.story_id)
    await build_visual().ainvoke({"brief": brief, "characters": bible, "only_ids": None}, _config(deps))
    await _maybe_rendered(deps)


async def run_render_node(deps: EngineDeps, params: dict) -> None:
    _, brief = await _brief(deps)
    bible = await deps.store.load_characters(deps.story_id)
    await build_visual().ainvoke({"brief": brief, "characters": bible, "only_ids": [params["node_id"]]}, _config(deps))
    await _maybe_rendered(deps)


async def run_fill_node(deps: EngineDeps, params: dict) -> None:
    _, brief = await _brief(deps)
    bible = await deps.store.load_characters(deps.story_id)
    await build_fill_graph().ainvoke({"brief": brief, "characters": bible, "node_id": params["node_id"],
                                      "instruction": params.get("instruction")}, _config(deps))


async def _character(deps: EngineDeps, character_id: str) -> tuple[list[CharacterProfile], CharacterProfile | None]:
    bible = await deps.store.load_characters(deps.story_id)
    return bible.characters, next((c for c in bible.characters if c.id == character_id), None)


async def run_complete_character(deps: EngineDeps, params: dict) -> None:
    _, brief = await _brief(deps)
    others, c = await _character(deps, params["character_id"])
    if c is None:
        return
    await build_complete_graph().ainvoke({"brief": brief, "character": c, "others": others}, _config(deps))


async def run_treatment(deps: EngineDeps, params: dict) -> None:
    """单独重写文字版故事（角色页"重新生成"），用当前的设定和角色。"""
    _, brief = await _brief(deps)
    bible = await deps.store.load_characters(deps.story_id)
    await write_treatment(deps, brief, bible.characters)


async def run_avatar(deps: EngineDeps, params: dict) -> None:
    _, brief = await _brief(deps)
    _, c = await _character(deps, params["character_id"])
    if c is None:
        return
    await build_avatar_graph().ainvoke({"brief": brief, "character": c}, _config(deps))


RUNS = {
    "intent_characters": run_intent_characters,
    "storyline": run_storyline,
    "visual": run_visual,
    "render_node": run_render_node,
    "fill_node": run_fill_node,
    "complete_character": run_complete_character,
    "avatar": run_avatar,
    "treatment": run_treatment,
}

__all__ = ["RUNS", "RejectedIdea", "generate_avatar"]
