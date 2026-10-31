"""每个故事可以调整的生成参数（作者在首页高级设置、故事线参数面板里改）。

默认值就是改造前写死在提示词和 Limits 里的值；超出硬上限的值会被收进范围内，不报错。
"""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, model_validator

# 每个参数的硬上限（作者只能在这个范围里调）
BOUNDS: dict[str, tuple[int, int]] = {
    "characters": (2, 6),
    "minutes": (3, 15),
    "acts": (2, 4),
    "scenes": (8, 24),
    "endings": (2, 6),
    "choices": (2, 4),
    "depth": (3, 10),
}

DIALOGUE_LINES: dict[str, tuple[int, int]] = {"short": (2, 4), "medium": (3, 7), "long": (6, 10)}
DIALOGUE_LABEL = {"short": "简短", "medium": "适中", "long": "充分"}


def _range(v, lo: int, hi: int, default: list[int]) -> list[int]:
    try:
        a, b = int(v[0]), int(v[1])
    except (TypeError, ValueError, IndexError):
        return list(default)
    a, b = max(lo, min(hi, a)), max(lo, min(hi, b))
    return [min(a, b), max(a, b)]


class GenerationSettings(BaseModel):
    characters: list[int] = Field(default_factory=lambda: [3, 5], description="角色数量范围")
    minutes: list[int] = Field(default_factory=lambda: [5, 8], description="预计游玩时长（分钟）")
    purpose: Literal["auto", "entertain", "educate", "promote"] = "auto"
    art_style: str = Field(default="", max_length=120, description="画风；空 = 由 AI 按题材决定")
    acts: int = Field(default=3, description="幕数")
    scenes: list[int] = Field(default_factory=lambda: [12, 18], description="场景总数（含结局）")
    endings: list[int] = Field(default_factory=lambda: [3, 5], description="结局数")
    choices: list[int] = Field(default_factory=lambda: [2, 3], description="每个场景的选项数")
    depth: list[int] = Field(default_factory=lambda: [4, 7], description="从起点到结局经过几个选择")
    dialogue: Literal["short", "medium", "long"] = "medium"

    @model_validator(mode="before")
    @classmethod
    def _clamp(cls, data):
        if not isinstance(data, dict):
            return data
        d = dict(data)
        defaults = cls.model_construct()
        for k in ("characters", "minutes", "scenes", "endings", "choices", "depth"):
            if k in d:
                d[k] = _range(d[k], *BOUNDS[k], getattr(defaults, k) if hasattr(defaults, k) else [0, 0])
        if "acts" in d:
            try:
                d["acts"] = max(BOUNDS["acts"][0], min(BOUNDS["acts"][1], int(d["acts"])))
            except (TypeError, ValueError):
                d["acts"] = 3
        if isinstance(d.get("art_style"), str):
            d["art_style"] = d["art_style"].strip()[:120]
        return d

    @model_validator(mode="after")
    def _consistent(self):
        # 场景数至少要放得下结局 + 每幕 2 个节点；最长路线不能超过场景数
        need = self.endings[1] + 2 * (self.acts - 1) + 1
        if self.scenes[1] < need:
            self.scenes = [min(self.scenes[0], need), need]
        if self.depth[1] >= self.scenes[1]:
            self.depth = [min(self.depth[0], self.scenes[1] - 1), self.scenes[1] - 1]
        return self

    # —— 给提示词用的派生值 ——
    def planned_per_act(self) -> list[int]:
        """每一幕计划的节点数：按 3 幕时 3 / 5 / 7 的比例分配到 scenes 的中位数，最后一幕包含全部结局。"""
        total = round((self.scenes[0] + self.scenes[1]) / 2)
        weights = [i + 1.5 for i in range(self.acts)]
        raw = [total * w / sum(weights) for w in weights]
        plan = [max(2, round(x)) for x in raw]
        plan[-1] = max(plan[-1], self.endings[1] + 2)
        return plan

    def lines_range(self) -> tuple[int, int]:
        return DIALOGUE_LINES[self.dialogue]
