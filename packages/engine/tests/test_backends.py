"""按 LLM_BACKEND 切换 OpenAI / OpenRouter：配置解析、请求参数、成本、额度判断、两家的生图请求（不连网）。"""
from __future__ import annotations

import asyncio
import base64
import json
from types import SimpleNamespace as NS

import httpx
import openai
import pytest
from pydantic import BaseModel

from inplay_engine.errors import QuotaExceeded, is_quota_error
from inplay_engine.llm.cost import openai_image_cost, openai_text_cost
from inplay_engine.llm.router import LLMRouter, LLMSettings
from inplay_engine.llm.structured import StructuredCaller
from inplay_engine.tools.image import (
    FakeImageClient,
    OpenAIImageClient,
    OpenRouterImageClient,
    QwenImageClient,
    make_image_client,
    to_data_url,
)

OLD_ENV = {"LLM_PROVIDER": "real", "OPENROUTER_API_KEY": "or-key", "OPENAI_API_KEY": "oa-key",
           "IMAGE_PROVIDER": "auto", "LLM_MODEL_MID": "deepseek/deepseek-v4-pro", "IMAGE_MODEL": "qwen/qwen-image-2.1-turbo"}


# —— 配置 ——

def test_default_backend_is_openai_and_ignores_openrouter_model_names():
    s = LLMSettings.from_env(OLD_ENV)
    assert s.backend == "openai" and s.api_key == "oa-key" and s.base_url == "https://api.openai.com/v1"
    assert s.models == {"strong": "gpt-5.5", "mid": "gpt-4.1", "cheap": "gpt-4.1-mini", "vision": "gpt-4.1-mini"}
    assert s.image_provider == "openai" and s.image_api_key == "oa-key"
    assert s.image_concurrency == 10
    assert s.node_reasoning == {"plot_planner": "low", "graph_builder": "low"}


def test_openrouter_backend_keeps_legacy_settings():
    s = LLMSettings.from_env({**OLD_ENV, "LLM_BACKEND": "openrouter"})
    assert s.api_key == "or-key" and s.base_url == "https://openrouter.ai/api/v1"
    assert s.models["mid"] == "deepseek/deepseek-v4-pro"  # 旧的 LLM_MODEL_* 算 OpenRouter 的
    assert s.image_provider == "openrouter" and s.image_concurrency == 16
    assert s.node_reasoning == {}


def test_backend_specific_overrides_and_mixed_image_provider():
    s = LLMSettings.from_env({**OLD_ENV, "OPENAI_MODEL_MID": "gpt-4.1-mini", "IMAGE_PROVIDER": "openrouter",
                              "OPENAI_REASONING_NODES": "graph_builder=medium", "IMAGE_MAX_CONCURRENCY": "8"})
    assert s.models["mid"] == "gpt-4.1-mini"
    assert s.node_reasoning == {"graph_builder": "medium"}
    assert (s.image_provider, s.image_api_key, s.image_base_url) == ("openrouter", "or-key", "https://openrouter.ai/api/v1")
    assert s.image_concurrency == 8
    with pytest.raises(ValueError):
        LLMSettings.from_env({**OLD_ENV, "LLM_BACKEND": "gemini"})


def test_request_options_per_backend():
    oa = LLMRouter(LLMSettings.from_env(OLD_ENV))
    assert oa.request_options("strong", "intent.brief_composer") == {"reasoning_effort": "none"}
    assert oa.request_options("strong", "story.plot_planner") == {"reasoning_effort": "low"}
    assert oa.request_options("mid", "story.scene_writer") == {}  # gpt-4.1 不支持思考参数
    assert oa.headers == {}
    orr = LLMRouter(LLMSettings.from_env({**OLD_ENV, "LLM_BACKEND": "openrouter"}))
    extra = orr.request_options("strong", "story.plot_planner")["extra_body"]
    assert extra["provider"]["require_parameters"] and extra["reasoning"] == {"enabled": False}
    assert "X-Title" in orr.headers


def test_costs_and_quota_detection():
    usage = NS(prompt_tokens=1_000_000, completion_tokens=100_000, prompt_tokens_details=NS(cached_tokens=500_000))
    assert openai_text_cost("gpt-4.1", usage) == pytest.approx(0.5 * 2 + 0.5 * 0.5 + 0.1 * 8)
    assert openai_text_cost("gpt-4.1-2025-04-14", usage) == openai_text_cost("gpt-4.1", usage)
    assert openai_text_cost("unknown-model", usage) is None
    img = {"input_tokens": 1100, "output_tokens": 1000, "input_tokens_details": {"text_tokens": 100, "image_tokens": 1000}}
    assert openai_image_cost("gpt-image-1-mini", img) == pytest.approx((100 * 2 + 1000 * 2.5 + 1000 * 8) / 1e6)
    assert is_quota_error(429, "You exceeded your current quota, please check your plan")
    assert is_quota_error(429, '{"error": {"code": "insufficient_quota"}}')
    assert not is_quota_error(429, "Rate limit reached for requests")
    assert is_quota_error(402, "") and is_quota_error(403, "Key limit exceeded")


# —— 文字调用：OpenAI 下的请求参数和成本 ——

class Out(BaseModel):
    title: str


class CapturingClient:
    def __init__(self, plan):
        self.plan, self.kwargs = list(plan), []
        self.chat = NS(completions=NS(create=self.create))

    async def create(self, **kw):
        self.kwargs.append(kw)
        item = self.plan.pop(0)
        if isinstance(item, Exception):
            raise item
        return item


def _resp(text, usage):
    return NS(choices=[NS(message=NS(content=text))], usage=usage)


def _bad_request(msg):
    r = httpx.Response(400, request=httpx.Request("POST", "https://api.openai.com/v1/chat/completions"))
    return openai.BadRequestError(msg, response=r, body=None)


def test_openai_call_sends_reasoning_effort_and_computes_cost():
    s = LLMSettings.from_env({**OLD_ENV, "LLM_STREAM": "false"})
    records: list = []

    async def record(c):
        records.append(c)
    usage = NS(prompt_tokens=1000, completion_tokens=100, prompt_tokens_details=NS(cached_tokens=0), model_extra={})
    client = CapturingClient([_bad_request("Unsupported parameter: 'temperature' is not supported with this model."),
                              _resp('{"title": "雨夜"}', usage)])
    caller = StructuredCaller(LLMRouter(s), record=record, job_id=None, story_id=None)
    caller._client = client
    out = asyncio.run(caller.call("strong", Out, [{"role": "user", "content": "hi"}], node="story.plot_planner"))
    assert out.title == "雨夜"
    first, second = client.kwargs
    assert first["model"] == "gpt-5.5" and first["reasoning_effort"] == "low" and first["temperature"] == 0.7
    assert "extra_body" not in first  # OpenRouter 专用参数不发给 OpenAI
    assert "temperature" not in second and second["reasoning_effort"] == "low"  # 只去掉被拒的参数
    assert records[-1].ok and records[-1].cost_cents == 2  # (1000×1.25 + 100×10) / 1e6 美元 × 7.2 → 1.62 分


# —— 生图 ——

PNG = base64.b64encode(b"img").decode()


def _mock(handler):
    def patch(client):
        client._client = lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler))
        return client
    return patch


def test_openai_image_generations_and_avatar_model():
    seen = []

    def handler(req: httpx.Request):
        seen.append((req.url.path, json.loads(req.content)))
        return httpx.Response(200, json={"data": [{"b64_json": PNG}],
                                         "usage": {"input_tokens": 50, "output_tokens": 1000,
                                                   "input_tokens_details": {"text_tokens": 50, "image_tokens": 0}}})
    c = _mock(handler)(OpenAIImageClient("https://api.openai.com/v1", "k", "gpt-image-1", "gpt-image-1-mini"))
    scene = asyncio.run(c.generate("雨夜的车站", negative="文字", aspect="16:9", seed=7))
    avatar = asyncio.run(c.generate("留学生头像", aspect="3:4"))
    (p1, b1), (_, b2) = seen
    assert p1 == "/v1/images/generations"
    assert b1["model"] == "gpt-image-1-mini" and b1["size"] == "1536x1024" and "避免：文字" in b1["prompt"]
    assert "seed" not in b1  # OpenAI 没有种子
    assert b2["model"] == "gpt-image-1" and b2["size"] == "1024x1536"
    assert scene.data == b"img" and scene.content_type == "image/jpeg" and scene.provider == "openai"
    assert avatar.model == "gpt-image-1" and scene.cost_usd > 0


def test_openai_image_edits_with_refs_and_rejected_param_retry():
    calls = []

    def handler(req: httpx.Request):
        body = req.content.decode("latin-1")
        calls.append((req.url.path, body))
        if len(calls) == 1:
            return httpx.Response(400, json={"error": {"message": "Unknown parameter: 'input_fidelity'."}})
        return httpx.Response(200, json={"data": [{"b64_json": PNG}]})
    c = _mock(handler)(OpenAIImageClient("https://api.openai.com/v1", "k", "gpt-image-1", "gpt-image-1-mini"))
    refs = [to_data_url("image/webp", b"face1"), to_data_url("image/webp", b"face2")]
    res = asyncio.run(c.generate("两人在咖啡馆", refs=refs))
    assert [p for p, _ in calls] == ["/v1/images/edits", "/v1/images/edits"]
    assert 'name="image[]"' in calls[1][1] and "face1" in calls[1][1] and "face2" in calls[1][1]
    assert "input_fidelity" in calls[0][1] and "input_fidelity" not in calls[1][1]
    assert res.data == b"img"


def test_openai_image_quota_stops_and_openrouter_still_sends_seed():
    def quota(req):
        return httpx.Response(429, json={"error": {"message": "You exceeded your current quota", "code": "insufficient_quota"}})
    c = _mock(quota)(OpenAIImageClient("https://api.openai.com/v1", "k", "gpt-image-1", "gpt-image-1-mini"))
    with pytest.raises(QuotaExceeded):
        asyncio.run(c.generate("x"))

    seen = []

    def ok(req):
        seen.append((req.url.path, json.loads(req.content)))
        return httpx.Response(200, json={"data": [{"b64_json": PNG}], "usage": {"cost": 0.0184}})
    o = _mock(ok)(OpenRouterImageClient("https://openrouter.ai/api/v1", "k", "qwen/qwen-image-2.1-turbo", {}))
    r = asyncio.run(o.generate("x", seed=42, aspect="3:4"))
    assert seen[0][0] == "/api/v1/images" and seen[0][1]["seed"] == 42 and seen[0][1]["aspect_ratio"] == "3:4"
    assert r.cost_usd == 0.0184


def test_make_image_client_follows_settings():
    oa = LLMSettings.from_env(OLD_ENV)
    assert isinstance(make_image_client(oa, {}), OpenAIImageClient)
    orr = LLMSettings.from_env({**OLD_ENV, "LLM_BACKEND": "openrouter"})
    assert isinstance(make_image_client(orr, {}), OpenRouterImageClient)
    fake = LLMSettings.from_env({**OLD_ENV, "IMAGE_PROVIDER": "fake"})
    assert isinstance(make_image_client(fake, {}), FakeImageClient)
    qwen = LLMSettings.from_env({**OLD_ENV, "LLM_BACKEND": "qwen", "QWEN_API_KEY": "qwen-key"})
    assert qwen.backend == "qwen" and qwen.models["mid"] == "qwen-plus" and qwen.image_model == "qwen-image-3.0"
    assert isinstance(make_image_client(qwen, {}), QwenImageClient)


def test_image_retry_waits_for_retry_after(monkeypatch):
    """限流 429：按服务商给的 Retry-After 等待后重试，成功后返回图片。"""
    waits: list[float] = []

    async def no_sleep(t):
        waits.append(t)
    monkeypatch.setattr("inplay_engine.tools.image.asyncio.sleep", no_sleep)
    calls = []

    def handler(req):
        calls.append(1)
        if len(calls) == 1:
            return httpx.Response(429, headers={"retry-after": "7"}, json={"error": {"message": "Rate limit reached"}})
        return httpx.Response(200, json={"data": [{"b64_json": PNG}]})
    c = _mock(handler)(OpenAIImageClient("https://api.openai.com/v1", "k", "gpt-image-1.5", "gpt-image-1-mini"))
    res = asyncio.run(c.generate("x"))
    assert res.data == b"img" and len(calls) == 2 and waits == [7.0]


async def test_reference_avatars_loaded_once_per_job():
    """画面任务：每个场景都带参考头像，但同一张头像在一个任务里只从数据库读一次。"""
    from inplay_engine.orchestrator.runs import RUNS
    from inplay_engine.testing import MemoryStoryStore, memory_deps

    store = MemoryStoryStore(idea="一个刚到德国的留学生")
    deps = memory_deps(store)
    await RUNS["intent_characters"](deps, {})
    store.locked = True
    await RUNS["storyline"](deps, {})
    loads: list[str] = []
    orig = deps.assets.load_image

    async def counting(aid):
        loads.append(aid)
        return await orig(aid)
    deps.assets.load_image = counting
    await RUNS["visual"](deps, {})
    assert loads and len(loads) == len(set(loads)) <= len(store.characters)
