"""故事地图：LLM 输出的骨架、修复补丁、草稿图（工程架构设计 5.4）。"""
from typing import Any, Literal

from pydantic import BaseModel, Field

from .enums import ContentStatus, EndingType, ImageStatus, ItemSource
from .scene import DialogueLine
from .visual import VisualBrief


# —— LLM 输出用（只有临时 key）——
class SkeletonNode(BaseModel):
    key: str = Field(description="节点 key，例如 n7；整张图内唯一")
    title: str = Field(description="节点标题，不超过 12 个字")
    summary: str = Field(description="这一段发生了什么，一两句话")
    act_ref: str
    beat_ref: str = ""
    character_ids: list[str] = Field(default_factory=list, description="出场角色的 id，只能用给定的角色 id")
    is_ending: bool = False
    ending_type: EndingType | None = None


class SkeletonEdge(BaseModel):
    from_key: str
    to_key: str
    label: str = Field(description="选项文字，不超过 16 个字，读起来像玩家会做的选择")


class GraphChunk(BaseModel):
    act_ref: str
    nodes: list[SkeletonNode]
    edges: list[SkeletonEdge] = Field(description="终点必须是本块里的节点；起点可以是之前任何块或本块的节点")


class PatchOp(BaseModel):
    op: Literal["add_node", "add_edge", "remove_edge", "retarget_edge", "set_ending", "remove_node"]
    node: SkeletonNode | None = None
    edge: SkeletonEdge | None = None
    target_key: str | None = Field(default=None, description="要操作的节点 key，或边的 'from_key->to_key'")
    new_to_key: str | None = None
    ending_type: EndingType | None = None


class GraphPatch(BaseModel):
    ops: list[PatchOp]


# —— 草稿图（数据库里的样子）——
class Point(BaseModel):
    x: float
    y: float


class GraphNode(BaseModel):
    id: str
    key: str
    title: str
    summary: str | None = None
    act_ref: str | None = None
    beat_ref: str | None = None
    narration: str | None = None
    lines: list[DialogueLine] = Field(default_factory=list)
    character_ids: list[str] = Field(default_factory=list)
    mood: str | None = None
    choice_setup: str | None = None
    visual_brief: VisualBrief | None = None
    is_start: bool = False
    is_ending: bool = False
    ending_type: EndingType | None = None
    content_status: ContentStatus = "empty"
    image_status: ImageStatus = "none"
    image_url: str | None = None
    source: ItemSource = "ai"
    pos: Point | None = None
    # 知识库模式（ToB）：不挂知识库的故事全是默认值
    point_ids: list[str] = Field(default_factory=list)
    citations: list[dict[str, Any]] = Field(default_factory=list)  # [Citation]
    interaction: dict[str, Any] | None = None  # Interaction；None = 普通选项
    is_gameover: bool = False
    ending_reason: str | None = None
    ending_citation: dict[str, Any] | None = None


class GraphEdge(BaseModel):
    id: str
    key: str
    from_node: str
    to_node: str
    label: str
    sort_order: int = 0
    source: ItemSource = "ai"
    assessment: dict[str, Any] | None = None  # Assessment
    quote_ref: dict[str, Any] | None = None  # Citation：选项文字就是知识库原文
    condition: Literal["pass", "fail"] | None = None  # 填写题节点的两条出边


class StoryGraph(BaseModel):
    story_id: str
    revision: int = 0
    nodes: list[GraphNode] = Field(default_factory=list)
    edges: list[GraphEdge] = Field(default_factory=list)
