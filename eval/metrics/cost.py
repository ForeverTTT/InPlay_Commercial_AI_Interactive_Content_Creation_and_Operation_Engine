"""成本和耗时：按 llm_calls 记录（内存版 MemoryStoryStore.calls）汇总；单位：元（cost_cents 是分）。"""
from __future__ import annotations

from collections import defaultdict

from inplay_engine.ports import CallRecord


def cost_metrics(calls: list[CallRecord]) -> dict:
    by_kind: dict[str, float] = defaultdict(float)
    for c in calls:
        by_kind[c.kind] += c.cost_cents / 100
    return {
        "calls": len(calls),
        "failed_calls": sum(1 for c in calls if not c.ok),
        "cost_yuan": round(sum(by_kind.values()), 3),
        "text_cost_yuan": round(by_kind.get("llm", 0.0) + by_kind.get("moderation", 0.0), 3),
        "image_cost_yuan": round(by_kind.get("image", 0.0), 3),
        "tokens_in": sum(c.tokens_in for c in calls),
        "tokens_out": sum(c.tokens_out for c in calls),
    }
