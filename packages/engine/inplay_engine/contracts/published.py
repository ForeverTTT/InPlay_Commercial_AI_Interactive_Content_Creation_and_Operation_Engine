"""发布快照，即 story_versions.graph_json（工程架构设计 5.7）。"""
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from .enums import EndingType
from .graph import Point
from .scene import DialogueLine


class PublishedStory(BaseModel):
    title: str
    logline: str = ""
    genre: str = ""
    tagline: str = ""  # 英文副标题
    tone: str = ""
    art_style: str = ""
    palette: list[str] = Field(default_factory=list)


class PublishedCharacter(BaseModel):
    id: str
    name: str
    role: str
    bio: str = ""
    avatar_url: str | None = None


class PublishedNode(BaseModel):
    id: str
    title: str
    act_ref: str | None = None
    narration: str
    lines: list[DialogueLine] = Field(default_factory=list)
    character_ids: list[str] = Field(default_factory=list)
    image_url: str | None
    is_ending: bool = False
    ending_type: EndingType | None = None
    pos: Point
    # 知识库模式：快照里只用短编号（p1 / s1），不暴露知识库内部 id
    points: list[str] = Field(default_factory=list)
    citations: list[dict[str, Any]] = Field(default_factory=list)  # [{source, quote, span}]
    interaction: dict[str, Any] | None = None
    is_gameover: bool = False
    ending_reason: str | None = None
    ending_citation: dict[str, Any] | None = None


class PublishedEdge(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str
    from_: str = Field(alias="from")
    to: str
    label: str
    sort_order: int = 0
    assessment: dict[str, Any] | None = None  # {verdict, point, rationale, source}
    quote_source: dict[str, Any] | None = None  # {source, quote}
    condition: Literal["pass", "fail"] | None = None


class PublishedGraph(BaseModel):
    schema_version: Literal["1.0"] = "1.0"
    story: PublishedStory
    characters: list[PublishedCharacter]
    start_node: str
    nodes: list[PublishedNode]
    edges: list[PublishedEdge]
    knowledge: dict[str, Any] | None = None  # {domain, points: {p1: {...}}, sources: {s1: {...}}}
