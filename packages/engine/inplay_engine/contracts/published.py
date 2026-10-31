"""发布快照，即 story_versions.graph_json（工程架构设计 5.7）。"""
from typing import Literal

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


class PublishedEdge(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str
    from_: str = Field(alias="from")
    to: str
    label: str
    sort_order: int = 0


class PublishedGraph(BaseModel):
    schema_version: Literal["1.0"] = "1.0"
    story: PublishedStory
    characters: list[PublishedCharacter]
    start_node: str
    nodes: list[PublishedNode]
    edges: list[PublishedEdge]
