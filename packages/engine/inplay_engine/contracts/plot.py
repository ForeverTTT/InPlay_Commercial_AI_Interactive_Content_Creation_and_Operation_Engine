"""故事线大纲（工程架构设计 5.4）。"""

from pydantic import BaseModel, Field

from .enums import EndingType


class Beat(BaseModel):
    key: str
    summary: str


class Act(BaseModel):
    key: str = Field(description="幕的 key，例如 act1")
    title: str
    beats: list[Beat]
    planned_nodes: int = Field(default=4, description="这一幕计划的节点数")


class BranchPoint(BaseModel):
    beat_key: str
    options: list[str]
    rejoin_beat: str | None = None


class EndingPlan(BaseModel):
    key: str
    ending_type: EndingType
    trigger: str


class PlotOutline(BaseModel):
    central_conflict: str
    acts: list[Act] = Field(description="3 幕")
    branch_plan: list[BranchPoint] = Field(default_factory=list)
    endings_plan: list[EndingPlan] = Field(description="3–5 个结局")
    must_include_coverage: dict[str, str] = Field(default_factory=dict)
