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
    # 每一步用哪家接口。空着的步骤沿用服务器的 LLM_BACKEND
    providers: dict[str, Literal["openai", "openrouter", "qwen"]] = Field(default_factory=dict)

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
        picked = d.get("providers") if isinstance(d.get("providers"), dict) else {}
        d["providers"] = {
            k: v for k, v in picked.items()
            if k in ("characters", "storyline", "visual", "treatment") and v in ("openai", "openrouter", "qwen")
        }
        return d

    @model_validator(mode="after")
    def _consistent(self):
        # 作者给的场景上限是硬上限，不再往上调：放不下时先减幕数、再减结局数。
        # 结构上每幕（最后一幕除外）至少 2 个场景，最后一幕至少 1 个普通场景 + 全部结局
        hi = self.scenes[1]
        self.acts = max(BOUNDS["acts"][0], min(self.acts, (hi - 1 - BOUNDS["endings"][0]) // 2 + 1))
        room = hi - 2 * (self.acts - 1) - 1
        e_hi = max(BOUNDS["endings"][0], min(self.endings[1], room))
        self.endings = [min(self.endings[0], e_hi), e_hi]
        # 最长路线不能超过场景数
        if self.depth[1] >= hi:
            self.depth = [min(self.depth[0], hi - 1), hi - 1]
        return self

    # —— 给提示词和硬性名额用的派生值 ——
    def act_floor(self, i: int) -> int:
        """第 i 幕结构上至少要有的场景数：普通幕 2 个；最后一幕 1 个普通场景 + 最少结局数。"""
        return self.endings[0] + 1 if i >= self.acts - 1 else 2

    def planned_per_act(self) -> list[int]:
        """每一幕计划的节点数，合计一定落在 scenes 范围内：目标是范围的中位数，按 3 幕时约 3 / 5 / 7 的比例分，
        最后一幕先放下全部结局（最多结局数 + 1 个普通场景），取整用最大余数法。"""
        mins = [2] * (self.acts - 1) + [self.endings[1] + 1]
        total = max(sum(mins), min(self.scenes[1], round((self.scenes[0] + self.scenes[1]) / 2)))
        weights = [i + 1.5 for i in range(self.acts)]
        raw = [total * w / sum(weights) for w in weights]
        plan = [max(m, int(x)) for m, x in zip(mins, raw)]
        while sum(plan) > total:  # 下限把总数顶高了：从比下限多得最多的幕里减
            j = max(range(self.acts), key=lambda k: plan[k] - mins[k])
            plan[j] -= 1
        for j in sorted(range(self.acts), key=lambda k: raw[k] - int(raw[k]), reverse=True):
            if sum(plan) >= total:
                break
            plan[j] += 1
        while sum(plan) < total:  # 余数分完还不够（下限占了位置）：补到最后一幕
            plan[-1] += 1
        return plan

    def lines_range(self) -> tuple[int, int]:
        return DIALOGUE_LINES[self.dialogue]
