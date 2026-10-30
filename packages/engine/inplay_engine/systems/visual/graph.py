"""④ 画面生产系统 VisualSystem（Agent 架构方案第 6 节）。

START → select_dirty_nodes ──Send(每个节点一个)──▶ render_one（prompt_builder → image_generator）→ END
P1 的 image_checker 由 FeatureFlags.image_checker 控制，P0 不运行。
"""
from __future__ import annotations

import operator
from functools import lru_cache
from typing import Annotated, TypedDict

from langgraph.graph import END, START, StateGraph

from ...contracts import CharacterBible, StoryBrief
from .nodes import fan_out_render, render_one, select_dirty_nodes


class VisualState(TypedDict, total=False):
    brief: StoryBrief
    characters: CharacterBible
    only_ids: list[str] | None
    targets: list[str]
    done: Annotated[list[str], operator.add]
    failed: Annotated[list[str], operator.add]


@lru_cache(maxsize=1)
def build_graph():
    g = StateGraph(VisualState)
    g.add_node("select_dirty_nodes", select_dirty_nodes)
    g.add_node("render_one", render_one)
    g.add_edge(START, "select_dirty_nodes")
    g.add_conditional_edges("select_dirty_nodes", lambda s: fan_out_render(s) or END, ["render_one", END])
    g.add_edge("render_one", END)
    return g.compile(name="VisualSystem")
