"""运行状态（Agent 架构方案 7.1）。产品阶段只看 stories.stage；每个子图有自己的 TypedDict 状态，这里是公共部分。"""
from __future__ import annotations

from typing import TypedDict

from ..contracts import CharacterBible, StoryBrief, StoryGraph


class RunState(TypedDict, total=False):
    story_id: str
    job_id: str
    brief: StoryBrief | None          # 启动时从存储读取，只读
    characters: CharacterBible | None  # 启动时读取；锁定后只读
    graph: StoryGraph | None          # 启动时读取最新草稿
