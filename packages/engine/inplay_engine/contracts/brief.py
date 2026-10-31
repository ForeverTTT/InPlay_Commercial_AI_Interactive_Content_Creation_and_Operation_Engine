"""故事设定（工程架构设计 5.2 / Agent 架构方案第 2 节）。"""
from typing import Literal

from pydantic import BaseModel, Field


class Setting(BaseModel):
    time: str = Field(description="故事发生的时间")
    place: str = Field(description="故事发生的地点")
    world_rules: list[str] = Field(default_factory=list, description="世界里的规则或背景事实")


class TargetShape(BaseModel):
    # 用 [最小, 最大] 两个数表示范围（不用 tuple：有些模型服务商不支持 JSON Schema 的 prefixItems）
    node_count: list[int] = Field(default_factory=lambda: [12, 20])
    ending_count: list[int] = Field(default_factory=lambda: [3, 5])
    depth: list[int] = Field(default_factory=lambda: [4, 7])
    minutes: list[int] = Field(default_factory=lambda: [5, 8])


class ArtStyle(BaseModel):
    description: str = Field(description="画风描述，可以直接拼进生图提示词，例如：电影感写实插画，冷暖对比光线")
    palette: list[str] = Field(default_factory=list, description="2–4 个主色调的十六进制色值，例如 #1E2A38")
    negative: str = Field(default="", description="不希望出现的画面元素")


class SafetyFlags(BaseModel):
    allowed: bool = True
    reasons: list[str] = Field(default_factory=list)


class IntentDraft(BaseModel):
    """intent_parser 的输出：从想法里抽取的要素和置信度。"""

    genre: str
    purpose: Literal["entertain", "educate", "promote", "other"]
    protagonist: str = Field(description="主角是谁")
    central_conflict: str = Field(description="核心冲突")
    setting_hint: str
    tone_hint: str
    must_include: list[str] = Field(default_factory=list)
    must_avoid: list[str] = Field(default_factory=list)
    art_style_hint: str = ""
    confidence: dict[str, float] = Field(default_factory=dict, description="各字段的置信度 0–1")


class StoryBrief(BaseModel):
    title_candidates: list[str] = Field(description="2–3 个标题备选，每个不超过 15 个字")
    title: str = Field(description="当前采用的标题，默认等于第一个候选")
    logline: str = Field(description="一句话简介，不超过 60 字")
    genre: str = Field(description="2–4 个字的类型，例如：留学、悬疑、职场、校园")
    tagline_en: str = Field(default="", description="英文副标题，2–5 个英文单词，像电影海报上的那一行，例如 A Story of Arrival")
    purpose: Literal["entertain", "educate", "promote", "other"]
    setting: Setting
    tone: str = Field(description="基调，例如：紧张而温暖")
    themes: list[str] = Field(default_factory=list)
    must_include: list[str] = Field(default_factory=list)
    must_avoid: list[str] = Field(default_factory=list)
    target_shape: TargetShape = Field(default_factory=TargetShape)
    art_style: ArtStyle
    language: str = "zh"
    open_questions: list[str] = Field(default_factory=list)
    safety: SafetyFlags = Field(default_factory=SafetyFlags)
