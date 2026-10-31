"""流式调用的卡住检测、额度用完、命中缓存的 token 记录（不连网：用假的 OpenAI 客户端）。"""
from __future__ import annotations

import asyncio
from types import SimpleNamespace as NS

import httpx
import openai
import pytest
from pydantic import BaseModel

from inplay_engine.errors import QuotaExceeded
from inplay_engine.llm.router import LLMRouter, LLMSettings
from inplay_engine.llm.structured import StructuredCaller


_SLEEP = asyncio.sleep  # 测试里会替换 asyncio.sleep（跳过重试退避），假服务商的"卡住"要用真的 sleep


class Out(BaseModel):
    title: str


def _chunk(text: str | None = None, usage=None):
    choices = [NS(delta=NS(content=text, model_extra={}))] if text is not None else []
    return NS(choices=choices, usage=usage)


class FakeStream:
    def __init__(self, chunks, delay_first: float = 0.0):
        self.chunks, self.delay_first = list(chunks), delay_first

    def __aiter__(self):
        return self

    async def __anext__(self):
        if not self.chunks:
            raise StopAsyncIteration
        if self.delay_first:
            await _SLEEP(self.delay_first)
            self.delay_first = 0.0
        return self.chunks.pop(0)

    async def close(self):
        pass


class FakeClient:
    """按顺序返回预设的结果：FakeStream 或要抛出的异常。"""

    def __init__(self, plan):
        self.plan, self.calls = list(plan), 0
        self.chat = NS(completions=NS(create=self.create))

    async def create(self, **kw):
        self.calls += 1
        item = self.plan.pop(0)
        if isinstance(item, Exception):
            raise item
        return item


def _caller(client, records):
    s = LLMSettings(provider="real", api_key="x", stream=True, first_token_s=0.2, idle_s=0.2, timeout_s=3)
    async def record(call):
        records.append(call)
    c = StructuredCaller(LLMRouter(s), record=record, job_id=None, story_id=None)
    c._client = client
    return c


USAGE = NS(prompt_tokens=100, completion_tokens=8, prompt_tokens_details=NS(cached_tokens=60), cost=0.0001, model_extra={})


def test_stalled_stream_is_retried_and_cached_tokens_recorded(monkeypatch):
    async def fast_sleep(t, *a, **k):  # 重试前的退避等待不真的等
        await _SLEEP(0)
    records: list = []
    stalled = FakeStream([_chunk('{"title": "x"}')], delay_first=1.0)  # 第一个字迟迟不来
    ok = FakeStream([_chunk('{"title": '), _chunk('"雨夜"}'), _chunk(usage=USAGE)])
    client = FakeClient([stalled, ok])
    caller = _caller(client, records)

    async def run():
        monkeypatch.setattr(asyncio, "sleep", fast_sleep)
        return await caller.call("mid", Out, [{"role": "user", "content": "hi"}], node="t")
    out = asyncio.run(run())
    assert out.title == "雨夜"
    assert client.calls == 2
    assert [r.ok for r in records] == [False, True]
    assert "没有开始输出" in records[0].error
    assert records[1].tokens_in == 100 and records[1].tokens_cached == 60


def test_quota_exceeded_stops_immediately():
    records: list = []
    resp = httpx.Response(403, request=httpx.Request("POST", "https://openrouter.ai/api/v1/chat/completions"))
    err = openai.APIStatusError("Key limit exceeded (total limit)", response=resp, body=None)
    client = FakeClient([err, FakeStream([_chunk('{"title": "x"}')])])
    caller = _caller(client, records)
    with pytest.raises(QuotaExceeded):
        asyncio.run(caller.call("mid", Out, [{"role": "user", "content": "hi"}], node="t"))
    assert client.calls == 1  # 不重试
    assert records and records[0].error == "quota exceeded"
