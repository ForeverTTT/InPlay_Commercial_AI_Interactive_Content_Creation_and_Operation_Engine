"""② 角色设计系统 CharacterSystem（Agent 架构方案第 4 节）。

START → cast_planner → cast_production → END
cast_production 在一个节点里按依赖并发：每个角色写好就存库并马上画头像；全部写好后整理重名和关系，
再写文字版故事（treatment），和还没画完的头像同时进行。
P1 的 cast_reviewer 由 FeatureFlags.reviewers 控制，P0 不运行。
另有两个小图：complete_character（续写简介）、avatar（重绘头像）。
"""
from __future__ import annotations

import operator
from functools import lru_cache
from typing import Annotated, TypedDict

from langgraph.graph import END, START, StateGraph

from ...contracts import CastPlan, CharacterProfile, StoryBrief
from .nodes import (
    avatar_generator,
    cast_planner,
    cast_production,
    character_completer,
)


class CharacterState(TypedDict, total=False):
    brief: StoryBrief
    plan: CastPlan | None
    profiles: Annotated[list[CharacterProfile], operator.add]
    characters: list[CharacterProfile]
    avatars_done: Annotated[list[str], operator.add]


@lru_cache(maxsize=1)
def build_graph():
    g = StateGraph(CharacterState)
    g.add_node("cast_planner", cast_planner)
    g.add_node("cast_production", cast_production)
    g.add_edge(START, "cast_planner")
    g.add_edge("cast_planner", "cast_production")
    g.add_edge("cast_production", END)
    return g.compile(name="CharacterSystem")


class CompleteState(TypedDict, total=False):
    brief: StoryBrief
    character: CharacterProfile
    others: list[CharacterProfile]


@lru_cache(maxsize=1)
def build_complete_graph():
    g = StateGraph(CompleteState)
    g.add_node("character_completer", character_completer)
    g.add_edge(START, "character_completer")
    g.add_edge("character_completer", END)
    return g.compile(name="complete_character")


class AvatarState(TypedDict, total=False):
    brief: StoryBrief
    character: CharacterProfile
    avatars_done: Annotated[list[str], operator.add]


@lru_cache(maxsize=1)
def build_avatar_graph():
    g = StateGraph(AvatarState)
    g.add_node("avatar_generator", avatar_generator)
    g.add_edge(START, "avatar_generator")
    g.add_edge("avatar_generator", END)
    return g.compile(name="avatar")
