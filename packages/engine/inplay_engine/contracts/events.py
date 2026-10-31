"""流式事件（工程架构设计 5.8）。worker 先写库，再把这些事件写进 Redis Stream，SSE 转给前端。"""
from typing import Annotated, Literal

from pydantic import BaseModel, Field, TypeAdapter

from .brief import StoryBrief
from .characters import CharacterProfile
from .enums import StoryStage
from .graph import GraphEdge, GraphNode
from .review import ValidationReport


class BaseEvent(BaseModel):
    job_id: str
    revision: int | None = None


class BriefReady(BaseEvent):
    type: Literal["brief_ready"] = "brief_ready"
    brief: StoryBrief


class CharacterAdded(BaseEvent):
    type: Literal["character_added"] = "character_added"
    character: CharacterProfile


class TreatmentReady(BaseEvent):
    """文字版故事写好了（和头像同时进行，不用等整个任务结束就能先看到）。"""
    type: Literal["treatment_ready"] = "treatment_ready"
    text: str


class CharacterUpdated(BaseEvent):
    type: Literal["character_updated"] = "character_updated"
    character: CharacterProfile


class AvatarReady(BaseEvent):
    type: Literal["avatar_ready"] = "avatar_ready"
    id: str
    url: str


class NodeAdded(BaseEvent):
    type: Literal["node_added"] = "node_added"
    node: GraphNode


class EdgeAdded(BaseEvent):
    type: Literal["edge_added"] = "edge_added"
    edge: GraphEdge


class NodeRemoved(BaseEvent):
    type: Literal["node_removed"] = "node_removed"
    id: str


class EdgeRemoved(BaseEvent):
    type: Literal["edge_removed"] = "edge_removed"
    id: str


class NodeContent(BaseEvent):
    type: Literal["node_content"] = "node_content"
    node: GraphNode


class ImageReady(BaseEvent):
    type: Literal["image_ready"] = "image_ready"
    id: str
    url: str


class Validation(BaseEvent):
    type: Literal["validation"] = "validation"
    report: ValidationReport


class Progress(BaseEvent):
    type: Literal["progress"] = "progress"
    step: str
    label: str = ""
    done: int = 0
    total: int = 0


class StageChanged(BaseEvent):
    type: Literal["stage_changed"] = "stage_changed"
    stage: StoryStage


class JobError(BaseEvent):
    type: Literal["error"] = "error"
    code: str
    message: str
    target: str | None = None


class JobDone(BaseEvent):
    type: Literal["done"] = "done"
    status: Literal["done", "failed", "cancelled"]


StreamEvent = Annotated[
    BriefReady | TreatmentReady | CharacterAdded | CharacterUpdated | AvatarReady | NodeAdded | EdgeAdded | NodeRemoved | EdgeRemoved | NodeContent | ImageReady | Validation | Progress | StageChanged | JobError | JobDone,
    Field(discriminator="type"),
]

STREAM_EVENT_ADAPTER: TypeAdapter = TypeAdapter(StreamEvent)
