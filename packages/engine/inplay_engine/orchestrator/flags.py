"""功能开关和消融开关（Agent 架构方案第 9 节）。P0 全部为 false 的是 P1 功能。"""
import json
from dataclasses import dataclass, fields


@dataclass
class FeatureFlags:
    # P1 功能（P0 关闭）
    clarify: bool = False
    reviewers: bool = False
    continuity: bool = False
    image_checker: bool = False
    narrator: bool = False
    token_stream: bool = False
    rate_limit: bool = False
    # 消融开关（只在 eval/ 里关闭）
    character_lock: bool = True       # 关闭 = 生成故事线时不提供角色设定
    graph_validator: bool = True      # 关闭 = 不做结构校验和修复
    reference_images: bool = True     # 关闭 = 生图不用头像作参考

    @classmethod
    def from_json(cls, raw: str | None) -> "FeatureFlags":
        data = json.loads(raw) if raw else {}
        names = {f.name for f in fields(cls)}
        return cls(**{k: bool(v) for k, v in data.items() if k in names})
