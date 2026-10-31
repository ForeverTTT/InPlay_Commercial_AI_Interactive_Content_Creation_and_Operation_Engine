"""③ 用户编辑之后的小入口（Agent 架构方案 5.3）。

- fill_node：对某个节点点"续写这一段"：context → scene_writer（单个节点）。
- validate_graph：纯代码，在 API 里同步运行 graph_rules，不进队列（见 apps/api/app/services/graph.py）。
- rewrite_nodes：P1（叙述者面板），由 FeatureFlags.narrator 控制，P0 不提供。
"""
from __future__ import annotations

from functools import lru_cache
from typing import TypedDict

from langchain_core.runnables import RunnableConfig
from langgraph.graph import END, START, StateGraph

from ...errors import QuotaExceeded
from ...contracts import CharacterBible, JobError, NodeContent, StoryBrief
from ...deps import deps_of
from .nodes.production import write_scene


class FillState(TypedDict, total=False):
    brief: StoryBrief
    characters: CharacterBible
    node_id: str
    instruction: str | None
    ok: bool


async def fill_prepare(state: FillState, config: RunnableConfig) -> dict:
    deps = deps_of(config)
    node, rev = await deps.store.set_node_content(state["node_id"], None, "writing")
    await deps.emit(NodeContent, node=node, revision=rev)
    await deps.progress("fill", f"「{node.title}」正在续写")
    return {}


async def fill_scene(state: FillState, config: RunnableConfig) -> dict:
    deps = deps_of(config)
    graph = await deps.store.load_graph(deps.story_id)
    nid = state["node_id"]
    if not any(n.id == nid for n in graph.nodes):  # 续写过程中节点被删掉：正常结束
        return {"ok": True}
    try:
        scene = await write_scene(deps, state["brief"], state["characters"], graph, nid, {}, state.get("instruction"))
    except QuotaExceeded:
        raise
    except Exception as e:
        if any(n.id == nid for n in (await deps.store.load_graph(deps.story_id)).nodes):
            node, rev = await deps.store.set_node_content(nid, None, "failed")
            await deps.emit(NodeContent, node=node, revision=rev)
            await deps.emit(JobError, code="scene_failed", message=f"这一段没能写成：{e}", target=nid)
        return {"ok": False}
    if scene is None:
        return {"ok": True}
    node, rev = await deps.store.set_node_content(nid, scene, "ready")
    await deps.emit(NodeContent, node=node, revision=rev)
    return {"ok": True}


@lru_cache(maxsize=1)
def build_fill_graph():
    g = StateGraph(FillState)
    g.add_node("fill_prepare", fill_prepare)
    g.add_node("scene_writer", fill_scene)
    g.add_edge(START, "fill_prepare")
    g.add_edge("fill_prepare", "scene_writer")
    g.add_edge("scene_writer", END)
    return g.compile(name="fill_node")
