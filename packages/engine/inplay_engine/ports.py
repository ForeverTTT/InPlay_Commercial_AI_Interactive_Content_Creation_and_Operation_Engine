"""引擎读写数据的端口（工程架构设计 10.1）。

引擎只通过这些接口访问数据：api/worker 提供 Postgres 版实现（apps/api/app/adapters），
测试和 eval 用 inplay_engine.testing 里的内存版实现。
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from typing import Protocol

from .contracts import (
    CharacterBible,
    CharacterProfile,
    ContentStatus,
    GraphEdge,
    GraphNode,
    GraphPatch,
    ImageStatus,
    PlotOutline,
    SceneContent,
    SkeletonEdge,
    SkeletonNode,
    StoryBrief,
    StoryGraph,
    StoryStage,
    StreamEvent,
)
from .contracts.settings import GenerationSettings


@dataclass
class CallRecord:
    job_id: str | None
    story_id: str | None
    agent_node: str
    kind: str  # llm / image / moderation
    model: str
    tokens_in: int = 0
    tokens_out: int = 0
    images: int = 0
    latency_ms: int = 0
    cost_cents: int = 0
    ok: bool = True
    error: str | None = None
    tokens_cached: int = 0  # 输入里命中服务商缓存的 token（价格约为原价的十分之一）


@dataclass
class ImageMeta:
    prompt: str
    ref_asset_ids: list[str] = field(default_factory=list)
    seed: int | None = None
    provider: str = ""
    model: str = ""
    aspect: str = "16:9"
    cost_cents: int = 0


@dataclass
class PatchResult:
    added_nodes: list[GraphNode] = field(default_factory=list)
    added_edges: list[GraphEdge] = field(default_factory=list)
    removed_node_ids: list[str] = field(default_factory=list)
    removed_edge_ids: list[str] = field(default_factory=list)
    updated_nodes: list[GraphNode] = field(default_factory=list)
    revision: int = 0


class StoryStore(Protocol):
    async def load_idea(self, story_id: str) -> str: ...
    async def load_brief(self, story_id: str) -> tuple[int, StoryBrief] | None: ...
    async def save_brief(self, story_id: str, brief: StoryBrief, source: str) -> int: ...
    async def load_characters(self, story_id: str) -> CharacterBible: ...
    # key_ids：预先分配好的 {角色位 key: 角色 id}，并行写角色、写一个存一个时关系也能对上；给了就按 p.sort_order 排序
    async def insert_characters(self, story_id: str, profiles: list[CharacterProfile],
                                key_ids: dict[str, str] | None = None) -> list[CharacterProfile]: ...
    async def update_character(self, character_id: str, fields: dict, *, only_empty: bool) -> CharacterProfile: ...
    async def clear_characters(self, story_id: str) -> None: ...
    async def load_graph(self, story_id: str) -> StoryGraph: ...
    async def clear_graph(self, story_id: str) -> int: ...
    async def insert_chunk(self, story_id: str, nodes: list[SkeletonNode], edges: list[SkeletonEdge],
                           key_map: dict[str, str], *, make_start: str | None = None
                           ) -> tuple[list[GraphNode], list[GraphEdge], int]: ...
    async def apply_patch(self, story_id: str, patch: GraphPatch, key_map: dict[str, str]) -> PatchResult: ...
    async def set_knowledge(self, story_id: str, nodes: list[dict], edges: list[dict]
                            ) -> tuple[list[GraphNode], list[GraphEdge], int]:
        """知识库模式：只改给出的键（节点 point_ids / citations / interaction / ending_reason / ending_citation；
        出边 assessment / quote_ref / condition）。"""
        ...
    async def save_outline(self, story_id: str, outline: PlotOutline, brief_version: int) -> int: ...
    async def set_node_content(self, node_id: str, scene: SceneContent | None,
                               status: ContentStatus) -> tuple[GraphNode, int]: ...
    async def set_node_image(self, node_id: str, asset_id: str | None, status: ImageStatus) -> GraphNode: ...
    async def set_character_avatar(self, character_id: str, asset_id: str | None) -> CharacterProfile: ...
    async def advance_stage(self, story_id: str, to: StoryStage) -> bool: ...
    async def update_progress(self, job_id: str, progress: dict) -> None: ...
    async def is_cancelled(self, job_id: str) -> bool: ...
    async def record_call(self, call: CallRecord) -> None: ...
    # 每个故事的生成参数（空 = 默认值）和文字版故事
    async def load_settings(self, story_id: str) -> GenerationSettings: ...
    async def load_treatment(self, story_id: str) -> str | None: ...
    async def save_treatment(self, story_id: str, text: str, source: str) -> None: ...


class AssetStore(Protocol):
    async def save_image(self, story_id: str, owner_kind: str, owner_id: str, data: bytes,
                         meta: ImageMeta) -> tuple[str, str]: ...  # (asset_id, "/api/assets/{asset_id}")

    async def load_image(self, asset_id: str) -> tuple[str, bytes]: ...  # (content_type, data)


class EventSink(Protocol):
    async def emit(self, event: StreamEvent) -> None: ...


class Clock(Protocol):
    def now(self) -> datetime: ...


class SystemClock:
    def now(self) -> datetime:
        return datetime.now().astimezone()


class JobCancelled(Exception):
    """任务被取消（故事被删除等），在下一个节点开始前抛出。"""
