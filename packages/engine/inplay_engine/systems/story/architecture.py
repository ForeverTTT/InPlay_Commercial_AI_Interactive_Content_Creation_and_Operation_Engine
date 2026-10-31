"""③ 故事线架构子图 StorylineArchitecture（Agent 架构方案 5.1）。

START → context_builder → plot_planner → graph_builder（按幕循环）
      → graph_validator ─(有 error 且还没修复过)─▶ graph_repairer → final_check → END
                         └────────────────────────────────────────▶ final_check
P1 的 plot_reviewer 由 FeatureFlags.reviewers 控制，P0 不运行。消融关闭 graph_validator 时直接结束。
"""
from __future__ import annotations

from functools import lru_cache
from typing import TypedDict

from langgraph.graph import END, START, StateGraph

from ...contracts import CharacterBible, PlotOutline, StoryBrief, ValidationReport
from .nodes.architecture import (
    after_builder,
    context_builder,
    final_check,
    graph_builder,
    graph_repairer,
    graph_validator,
    plot_planner,
)


class ArchitectureState(TypedDict, total=False):
    brief: StoryBrief
    brief_version: int
    characters: CharacterBible
    validate: bool
    treatment: str  # 作者确认过的文字版故事（可以为空）
    context: dict
    outline: PlotOutline | None
    act_index: int
    key_map: dict[str, str]
    report: ValidationReport | None
    repair_round: int


def _after_builder(state):
    nxt = after_builder(state)
    if nxt == "graph_validator" and not state.get("validate", True):
        return END
    return nxt


def _after_validator(state):
    if not state["report"].ok and state.get("repair_round", 0) < 1:
        return "graph_repairer"
    return "final_check"


@lru_cache(maxsize=1)
def build_graph():
    g = StateGraph(ArchitectureState)
    g.add_node("context_builder", context_builder)
    g.add_node("plot_planner", plot_planner)
    g.add_node("graph_builder", graph_builder)
    g.add_node("graph_validator", graph_validator)
    g.add_node("graph_repairer", graph_repairer)
    g.add_node("final_check", final_check)
    g.add_edge(START, "context_builder")
    g.add_edge("context_builder", "plot_planner")
    g.add_edge("plot_planner", "graph_builder")
    g.add_conditional_edges("graph_builder", _after_builder,
                            {"graph_builder": "graph_builder", "graph_validator": "graph_validator", END: END})
    g.add_conditional_edges("graph_validator", _after_validator,
                            {"graph_repairer": "graph_repairer", "final_check": "final_check"})
    g.add_edge("graph_repairer", "final_check")
    g.add_edge("final_check", END)
    return g.compile(name="StorylineArchitecture")
