"""③ 内容生产子图 SceneProduction（Agent 架构方案 5.2）。

START → topo_planner → dag_writer（按依赖并发写每个节点：前驱写完就开始）→ production_done → END
P1 的 continuity_checker 由 FeatureFlags.continuity 控制，P0 不运行。
"""
from __future__ import annotations

from functools import lru_cache
from typing import Annotated, TypedDict

from langgraph.graph import END, START, StateGraph

from ...contracts import CharacterBible, SceneContent, StoryBrief
from .nodes.production import dag_writer, production_done, topo_planner


def merge_dicts(a: dict, b: dict) -> dict:
    return {**(a or {}), **(b or {})}


class ProductionState(TypedDict, total=False):
    brief: StoryBrief
    characters: CharacterBible
    only_ids: list[str] | None
    instruction: str | None
    layers: list[list[str]]
    layer_index: int
    total: int
    written: Annotated[dict[str, SceneContent], merge_dicts]


@lru_cache(maxsize=1)
def build_graph():
    g = StateGraph(ProductionState)
    g.add_node("topo_planner", topo_planner)
    g.add_node("dag_writer", dag_writer)
    g.add_node("production_done", production_done)
    g.add_edge(START, "topo_planner")
    g.add_edge("topo_planner", "dag_writer")
    g.add_edge("dag_writer", "production_done")
    g.add_edge("production_done", END)
    return g.compile(name="SceneProduction")
