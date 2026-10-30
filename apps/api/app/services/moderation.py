"""ModerationService：发布前的内容安全检查（关键词 + 便宜模型），结果按 (story_id, revision) 缓存 5 分钟。"""
from __future__ import annotations

import time

from inplay_engine.llm import LLMRouter, StructuredCaller
from inplay_engine.ports import CallRecord
from inplay_engine.tools.moderation import ModerationResult, make_moderator

from ..core.config import get_settings

_CACHE: dict[tuple[str, int], tuple[float, ModerationResult]] = {}
TTL = 300


def _caller(pool, story_id: str) -> StructuredCaller:
    settings = get_settings().llm

    async def record(call: CallRecord):
        await pool.execute("""insert into llm_calls (story_id, agent_node, kind, model, tokens_in, tokens_out, latency_ms,
                              cost_cents, ok, error) values ($1, $2, 'moderation', $3, $4, $5, $6, $7, $8, $9)""",
                           story_id, call.agent_node, call.model, call.tokens_in, call.tokens_out, call.latency_ms,
                           call.cost_cents, call.ok, call.error)

    return StructuredCaller(LLMRouter(settings), record=record, job_id=None, story_id=story_id)


async def check(pool, story_id: str, revision: int, texts: list[str]) -> ModerationResult:
    key = (story_id, revision)
    hit = _CACHE.get(key)
    if hit and time.monotonic() - hit[0] < TTL:
        return hit[1]
    settings = get_settings().llm
    try:
        res = await make_moderator(settings.moderation_provider, _caller(pool, story_id)).check(texts)
    except Exception as e:  # 审核服务失败：按不通过处理，提示稍后再试
        return ModerationResult(False, [f"内容安全检查暂时不可用，请稍后再试（{type(e).__name__}）"])
    _CACHE[key] = (time.monotonic(), res)
    return res


def cached(story_id: str, revision: int) -> ModerationResult | None:
    hit = _CACHE.get((story_id, revision))
    return hit[1] if hit and time.monotonic() - hit[0] < TTL else None
