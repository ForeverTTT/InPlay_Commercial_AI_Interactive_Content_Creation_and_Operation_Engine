"""审查和校验（工程架构设计 5.6）。"""
from typing import Literal

from pydantic import BaseModel, Field

IssueCode = Literal[
    # 错误
    "cycle", "no_start", "multi_start", "out_degree_low", "out_degree_high",
    "ending_has_out_edges", "too_few_endings", "unreachable", "dead_end",
    "duplicate_edge", "self_loop", "unknown_speaker", "unknown_character",
    "empty_content", "missing_image", "image_dirty", "moderation_blocked",
    # 知识库模式（ToB 技术设计 6.3）
    "violation_to_good", "escalation_no_recovery", "no_compliant_route", "gameover_no_reason",
    "point_uncovered", "input_edges", "gameover_count",
    # 警告
    "node_count_range", "ending_count_range", "depth_range",
]


class Issue(BaseModel):
    code: IssueCode
    severity: Literal["error", "warn"]
    target: str | None = None
    message: str


class ValidationReport(BaseModel):
    ok: bool
    issues: list[Issue] = Field(default_factory=list)


class ReviewReport(BaseModel):
    passed: bool
    issues: list[Issue] = Field(default_factory=list)


class ModerationVerdict(BaseModel):
    """内容审核模型的输出。"""

    allowed: bool = Field(description="内容是否可以发布")
    reasons: list[str] = Field(default_factory=list, description="不允许时的中文原因")
