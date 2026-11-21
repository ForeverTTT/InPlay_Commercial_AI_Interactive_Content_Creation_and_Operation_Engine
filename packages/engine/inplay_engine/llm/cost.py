"""成本记录（Agent 架构方案第 8 节）。

OpenRouter 在返回里给出每次调用的实际成本（美元）；OpenAI 不给，按下面的价格表和 token 数计算。
价格是 2026-11-02 整理的估算值（美元 / 百万 token），以 OpenAI 官网为准；表里没有的模型记为 0。
"""
import logging
from dataclasses import dataclass, field
from typing import Any

log = logging.getLogger("inplay.cost")

# 文字：(输入, 命中缓存的输入, 输出)
OPENAI_TEXT_PRICES: dict[str, tuple[float, float, float]] = {
    "gpt-4.1": (2.0, 0.5, 8.0),
    "gpt-4.1-mini": (0.4, 0.1, 1.6),
    "gpt-4o": (2.5, 1.25, 10.0),
    "gpt-4o-mini": (0.15, 0.075, 0.6),
    "gpt-5": (1.25, 0.125, 10.0),
    "gpt-5-mini": (0.25, 0.025, 2.0),
    "gpt-5-nano": (0.05, 0.005, 0.4),
    "gpt-5.5": (1.25, 0.125, 10.0),  # 未核实：按 gpt-5 估算
}
# 向量化：每百万输入 token 的价格（没有输出）
OPENAI_EMBEDDING_PRICES: dict[str, float] = {
    "text-embedding-3-small": 0.02,
    "text-embedding-3-large": 0.13,
}
# 生图：(文字输入, 图片输入, 图片输出)
OPENAI_IMAGE_PRICES: dict[str, tuple[float, float, float]] = {
    "gpt-image-1": (5.0, 10.0, 40.0),
    "gpt-image-1-mini": (2.0, 2.5, 8.0),
}
_warned: set[str] = set()


def _price(table: dict, model: str):
    """精确匹配，其次匹配带日期的快照名（gpt-4.1-2025-04-14 → gpt-4.1）。"""
    if model in table:
        return table[model]
    for name in sorted(table, key=len, reverse=True):
        if model.startswith(name + "-2"):
            return table[name]
    if model not in _warned:
        _warned.add(model)
        log.warning("no price for %s: cost recorded as 0", model)
    return None


def _get(obj: Any, key: str, default: Any = 0) -> Any:
    if obj is None:
        return default
    if isinstance(obj, dict):
        return obj.get(key, default)
    return getattr(obj, key, default)


def openai_text_cost(model: str, usage: Any) -> float | None:
    p = _price(OPENAI_TEXT_PRICES, model)
    if p is None or usage is None:
        return None
    tin = _get(usage, "prompt_tokens") or 0
    tout = _get(usage, "completion_tokens") or 0
    cached = _get(_get(usage, "prompt_tokens_details", None), "cached_tokens") or 0
    return ((tin - cached) * p[0] + cached * p[1] + tout * p[2]) / 1_000_000


def openai_image_cost(model: str, usage: dict | None) -> float:
    p = _price(OPENAI_IMAGE_PRICES, model)
    if p is None or not usage:
        return 0.0
    details = usage.get("input_tokens_details") or {}
    tin = usage.get("input_tokens") or 0
    img_in = details.get("image_tokens") or 0
    text_in = details.get("text_tokens", tin - img_in) or 0
    return (text_in * p[0] + img_in * p[1] + (usage.get("output_tokens") or 0) * p[2]) / 1_000_000


def usd_to_cents(usd: float | None, rate: float) -> int:
    """美元 → 人民币分。"""
    if not usd:
        return 0
    return max(1, round(usd * rate * 100))


@dataclass
class CostLedger:
    items: list[tuple[str, int, int, int, int]] = field(default_factory=list)

    def add(self, node: str, tokens_in: int, tokens_out: int, images: int, cents: int) -> None:
        self.items.append((node, tokens_in, tokens_out, images, cents))

    def total_cents(self) -> int:
        return sum(i[4] for i in self.items)
