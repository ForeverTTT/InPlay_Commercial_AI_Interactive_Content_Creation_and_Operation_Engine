"""场景内容（工程架构设计 5.5）。"""
from pydantic import BaseModel, Field

from .visual import VisualBrief


class DialogueLine(BaseModel):
    speaker: str | None = Field(default=None, description="说话角色的 id；旁白为 null")
    text: str


class SceneContent(BaseModel):
    node_id: str
    narration: str = Field(description="场景描述，100–250 字，第二人称或第三人称")
    lines: list[DialogueLine] = Field(description="3–8 句对白")
    mood: str
    choice_setup: str = Field(description="让出边的选项在剧情上顺理成章的铺垫")
    visual_brief: VisualBrief
