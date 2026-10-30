"""角色（工程架构设计 5.3）。"""
from pydantic import BaseModel, Field

from .enums import NarrativeFunction


class Relation(BaseModel):
    target: str = Field(description="生成时是对方角色的 key，写库后是角色 uuid")
    relation: str = Field(description="关系，例如：室友、暗中竞争")


class CharacterProfile(BaseModel):
    id: str | None = None
    key: str = Field(description="临时 key，例如 c1、c2")
    name: str
    role: str = Field(description="身份，例如：留学生、房东")
    narrative_function: NarrativeFunction = "other"
    personality: list[str] = Field(default_factory=list, description="2–4 个性格关键词")
    motivation: str = ""
    secret: str | None = None
    speech_style: str = Field(default="", description="说话风格，写对白时会用到")
    relationships: list[Relation] = Field(default_factory=list)
    bio: str = Field(default="", description="两三句话的简介")
    appearance: str = Field(default="", description="外貌描述：年龄、发型、服装、标志性特征，用于生成头像")
    is_user_created: bool = False
    avatar_url: str | None = None
    sort_order: int = 0


class CastSlot(BaseModel):
    slot_key: str = Field(description="角色位的 key，例如 c1")
    narrative_function: NarrativeFunction
    conflict_role: str = Field(description="这个角色和核心冲突的关系")
    covers_must_include: list[str] = Field(default_factory=list)


class CastPlan(BaseModel):
    slots: list[CastSlot] = Field(description="3–5 个角色位")


class CharacterCompletion(BaseModel):
    """character_completer 的输出：只补全空字段。"""

    role: str = ""
    personality: list[str] = Field(default_factory=list)
    motivation: str = ""
    speech_style: str = ""
    bio: str = ""
    appearance: str = ""


class CharacterBible(BaseModel):
    locked: bool
    characters: list[CharacterProfile]

    def by_id(self) -> dict[str, CharacterProfile]:
        return {c.id: c for c in self.characters if c.id}
