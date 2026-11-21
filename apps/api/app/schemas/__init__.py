"""请求模型（工程架构设计 8.3）。响应大多直接由 SQL 的 json_build_object 组装，字段名和契约一致。"""
from __future__ import annotations

from typing import Literal

from inplay_engine.contracts import (
    DialogueLine,
    EndingType,
    GenerationSettings,
    Limits,
    PlayEventType,
    PlaySource,
    Visibility,
)
from pydantic import BaseModel, Field


class KnowledgeItem(BaseModel):
    kb_id: str
    point_ids: list[str] = Field(default_factory=list, max_length=200)  # 空 = 该知识库的全部知识点


class KnowledgeIn(BaseModel):
    items: list[KnowledgeItem] = Field(default_factory=list, max_length=5)


class StoryIn(BaseModel):
    idea: str = Field(min_length=Limits.IDEA_MIN, max_length=Limits.IDEA_MAX)
    # 首页高级设置里的生成参数；不给 = 全部用默认值
    settings: GenerationSettings | None = None
    # 引入的知识库（ToB）：作者自己选，不给 = 普通故事
    knowledge: KnowledgeIn | None = None


class KbIn(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    domain: str = Field(default="", max_length=40)


class KbPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=40)
    domain: str | None = Field(default=None, max_length=40)


class KbDocumentIn(BaseModel):
    filename: str = Field(min_length=1, max_length=200)
    data: str = Field(description="文件内容的 base64（UTF-8 或 GB18030 的 TXT）", max_length=7_200_000)


class KbCategoryPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=40)
    description: str | None = Field(default=None, max_length=200)
    sort: int | None = None


class KbPointPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=40)
    summary: str | None = Field(default=None, max_length=400)
    kind: Literal["rule", "procedure", "definition", "red_flag", "example"] | None = None
    must_rule: str | None = Field(default=None, max_length=400)  # "" = 清空
    category_id: str | None = None
    merge_into: str | None = None


class AssessmentPatch(BaseModel):
    verdict: Literal["compliant", "risky", "violation", "neutral"]
    rationale: str | None = Field(default=None, max_length=200)
    lock: bool = True


class InteractionPatch(BaseModel):
    interaction: dict | None  # None = 改回普通选项
    lock: bool = True


class SettingsIn(BaseModel):
    settings: GenerationSettings


class TreatmentIn(BaseModel):
    text: str = Field(min_length=20, max_length=3000)


class StoryPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=Limits.TITLE_MAX)
    logline: str | None = Field(default=None, max_length=Limits.LOGLINE_MAX)
    tone: str | None = Field(default=None, max_length=30)
    art_style: str | None = Field(default=None, max_length=200)
    visibility: Visibility | None = None
    last_step: Literal["characters", "storyline", "visual", "publish"] | None = None


class MePatch(BaseModel):
    nickname: str = Field(min_length=1, max_length=Limits.NICKNAME_MAX)


class CharacterIn(BaseModel):
    name: str = Field(min_length=1, max_length=20)
    role: str = Field(default="", max_length=20)
    personality: list[str] = Field(default_factory=list, max_length=6)
    motivation: str = Field(default="", max_length=200)
    speech_style: str = Field(default="", max_length=100)
    bio: str = Field(default="", max_length=300)
    appearance: str = Field(default="", max_length=300)


class CharacterPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=20)
    role: str | None = Field(default=None, max_length=20)
    personality: list[str] | None = Field(default=None, max_length=6)
    motivation: str | None = Field(default=None, max_length=200)
    secret: str | None = Field(default=None, max_length=200)
    speech_style: str | None = Field(default=None, max_length=100)
    bio: str | None = Field(default=None, max_length=300)
    appearance: str | None = Field(default=None, max_length=300)


class Pos(BaseModel):
    x: float
    y: float


class NodeIn(BaseModel):
    revision: int
    title: str = Field(min_length=1, max_length=Limits.NODE_TITLE_MAX)
    pos: Pos | None = None
    is_ending: bool = False
    ending_type: EndingType | None = None


class NodePatch(BaseModel):
    revision: int
    title: str | None = Field(default=None, min_length=1, max_length=Limits.NODE_TITLE_MAX)
    narration: str | None = Field(default=None, max_length=Limits.NARRATION_MAX)
    lines: list[DialogueLine] | None = Field(default=None, max_length=Limits.LINES_PER_NODE_MAX)
    character_ids: list[str] | None = Field(default=None, max_length=6)
    is_start: bool | None = None
    is_ending: bool | None = None
    ending_type: EndingType | None = None


class EdgeIn(BaseModel):
    revision: int
    from_node: str
    to_node: str
    label: str = Field(min_length=1, max_length=Limits.CHOICE_LABEL_MAX)


class EdgePatch(BaseModel):
    revision: int
    label: str | None = Field(default=None, min_length=1, max_length=Limits.CHOICE_LABEL_MAX)
    to_node: str | None = None
    sort_order: int | None = None


class PositionItem(BaseModel):
    node_id: str
    x: float
    y: float


class PositionsIn(BaseModel):
    positions: list[PositionItem] = Field(max_length=200)


class ValidateIn(BaseModel):
    mode: Literal["full", "confirm", "publish"] = "full"


class RevisionIn(BaseModel):
    revision: int


class FillIn(BaseModel):
    instruction: str | None = Field(default=None, max_length=200)


class PublishIn(BaseModel):
    revision: int
    cover_node_id: str
    title: str = Field(min_length=1, max_length=Limits.TITLE_MAX)
    logline: str = Field(default="", max_length=Limits.LOGLINE_MAX)
    visibility: Literal["public", "unlisted"] = "public"
    positions: list[PositionItem] = Field(default_factory=list, max_length=200)


class SessionIn(BaseModel):
    story_id: str
    version_id: str
    source: PlaySource = "direct"
    # 结局页"回到上一个分岔点"：从哪一局、哪个分岔节点重选
    parent_session_id: str | None = None
    branch_node_id: str | None = None


class PlayEventIn(BaseModel):
    event_id: str
    type: PlayEventType
    node_id: str | None = None
    edge_id: str | None = None
    seq: int
    dwell_ms: int | None = None
    client_ts: str | None = None
    meta: dict | None = None  # 填写题：{passed, hits}；后端只保留白名单字段（不存玩家原文）


class EventsIn(BaseModel):
    player_id: str | None = None  # 旧版客户端会带；身份以 cookie 为准
    events: list[PlayEventIn] = Field(max_length=Limits.EVENT_BATCH_MAX)


class EndIn(BaseModel):
    player_id: str | None = None
    reason: Literal["restart"] = "restart"
