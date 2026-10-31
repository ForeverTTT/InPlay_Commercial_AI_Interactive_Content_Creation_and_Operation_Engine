"""① 意图理解系统 IntentSystem（Agent 架构方案第 3 节）。

START ─┬─▶ intent_parser ─┐
       └─▶ safety_gate ───┴─▶（两个都完成）─(不合规)─▶ END
                                   └─▶ brief_composer → END
理解想法和内容安全检查只读同一句想法，互不依赖，同时进行。
P1 的 gap_detector / clarifier / brief_reviewer 由 FeatureFlags.clarify / reviewers 控制，P0 不运行。
"""
from __future__ import annotations

from functools import lru_cache
from typing import TypedDict

from langgraph.graph import END, START, StateGraph

from ...contracts import IntentDraft, SafetyFlags, StoryBrief
from .nodes import brief_composer, intent_parser, safety_gate


class IntentState(TypedDict, total=False):
    idea: str
    draft: IntentDraft | None
    brief: StoryBrief | None
    brief_version: int
    rejected: SafetyFlags | None


@lru_cache(maxsize=1)
def build_graph():
    g = StateGraph(IntentState)
    g.add_node("intent_parser", intent_parser)
    g.add_node("safety_gate", safety_gate)
    g.add_node("brief_composer", brief_composer)
    g.add_node("join", lambda s: {})
    g.add_edge(START, "intent_parser")
    g.add_edge(START, "safety_gate")
    g.add_edge(["intent_parser", "safety_gate"], "join")
    g.add_conditional_edges("join", lambda s: END if s.get("rejected") else "brief_composer",
                            {END: END, "brief_composer": "brief_composer"})
    g.add_edge("brief_composer", END)
    return g.compile(name="IntentSystem")
