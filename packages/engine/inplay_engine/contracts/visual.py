"""画面（工程架构设计 5.5）。"""
from typing import Literal

from pydantic import BaseModel, Field


class VisualBrief(BaseModel):
    setting: str = Field(description="场景：地点、时间、天气")
    characters_present: list[str] = Field(default_factory=list, description="画面里出现的角色 id")
    composition: str = Field(default="", description="构图，例如：中景，主角在画面左侧")
    lighting: str = Field(default="", description="光线")
    mood: str = Field(default="", description="氛围")


class ImagePrompt(BaseModel):
    prompt: str = Field(description="生图提示词，具体描述画面")
    negative: str = ""
    ref_character_ids: list[str] = Field(default_factory=list, description="用哪些角色的头像作参考，最多 4 个")
    aspect: Literal["16:9", "3:4"] = "16:9"
