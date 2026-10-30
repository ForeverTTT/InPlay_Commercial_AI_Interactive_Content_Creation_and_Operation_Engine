"""统一的结构化调用（Agent 架构方案第 2 节）。

- 经 OpenRouter 的 OpenAI 兼容接口调用；response_format 用 json_schema，并要求 provider.require_parameters，
  只把请求发给支持结构化输出的服务商；服务商拒绝 json_schema 时退回 json_object + 提示词里的 schema。
- Pydantic 校验失败时，把错误喂回模型重试，最多 max_retries 次；仍失败抛 StructuredOutputError。
- 无论成败都记录 llm_calls（tokens、耗时、成本）。
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from collections.abc import Awaitable, Callable
from typing import Any, TypeVar

import openai
from pydantic import BaseModel, ValidationError

from ..ports import CallRecord
from .cost import CostLedger, usd_to_cents
from .fake import FakeLLM
from .router import LLMRouter, ModelRole

T = TypeVar("T", bound=BaseModel)
log = logging.getLogger("inplay.llm")

_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$", re.MULTILINE)


class StructuredOutputError(Exception):
    pass


def _strip(content: str) -> str:
    content = content.strip()
    if content.startswith("```"):
        content = _FENCE.sub("", content).strip()
    # 有的模型会在 JSON 前后加说明文字：截取第一个 { 到最后一个 }
    if not content.startswith("{"):
        i, j = content.find("{"), content.rfind("}")
        if i != -1 and j > i:
            content = content[i:j + 1]
    return content


class StructuredCaller:
    def __init__(self, router: LLMRouter, *, record: Callable[[CallRecord], Awaitable[None]],
                 job_id: str | None, story_id: str | None, ledger: CostLedger | None = None,
                 semaphore: asyncio.Semaphore | None = None):
        self.router = router
        self.settings = router.settings
        self.record = record
        self.job_id = job_id
        self.story_id = story_id
        self.ledger = ledger or CostLedger()
        self.sem = semaphore or asyncio.Semaphore(self.settings.max_concurrency)
        self.fake = FakeLLM(self.settings.fake_latency_s) if self.settings.provider == "fake" else None
        self._client: openai.AsyncOpenAI | None = None

    @property
    def client(self) -> openai.AsyncOpenAI:
        if self._client is None:
            self._client = openai.AsyncOpenAI(
                base_url=self.settings.base_url, api_key=self.settings.api_key,
                default_headers=self.router.headers, timeout=self.settings.timeout_s, max_retries=0,
            )
        return self._client

    async def call(self, role: ModelRole, schema: type[T], messages: list[dict], *, node: str,
                   prompt_version: str = "v1", temperature: float = 0.7, max_retries: int = 2,
                   fake_ctx: dict | None = None) -> T:
        agent_node = f"{node}@{prompt_version}"
        if self.fake is not None:
            t0 = time.perf_counter()
            async with self.sem:
                obj = await self.fake.generate(schema, fake_ctx or {}, messages)
            await self._record(agent_node, role, 0, 0, 0, t0, True, None)
            return obj
        return await self._call_real(role, schema, messages, agent_node, temperature, max_retries)

    async def _call_real(self, role, schema, messages, agent_node, temperature, max_retries):
        js = schema.model_json_schema()
        schema_text = json.dumps(js, ensure_ascii=False)
        msgs = [dict(m) for m in messages]
        hint = ("\n\n只输出一个 JSON 对象，不要输出任何解释或 Markdown。JSON 必须符合下面的 JSON Schema：\n" + schema_text)
        if msgs and msgs[0]["role"] == "system":
            msgs[0]["content"] += hint
        else:
            msgs.insert(0, {"role": "system", "content": hint.strip()})
        response_format: dict[str, Any] = {
            "type": "json_schema",
            "json_schema": {"name": schema.__name__, "schema": js, "strict": False},
        }
        model = self.router.model(role)
        reasoning = self.router.settings.reasoning_body(role)
        last_err = ""
        attempt = 0
        transient = 0
        while attempt <= max_retries:
            t0 = time.perf_counter()
            try:
                # sort=throughput：同一个模型有多家服务商，优先发给吞吐高的（卡住重试时也换到更快的）
                extra: dict[str, Any] = {"provider": {"require_parameters": True, "sort": "throughput"},
                                         "usage": {"include": True}}
                if reasoning is not None:
                    extra["reasoning"] = reasoning
                async with self.sem:
                    # 总时长上限：OpenRouter 生成期间会持续发送保活注释，HTTP 读超时永远不会触发，服务商卡住时会一直挂着
                    resp = await asyncio.wait_for(self.client.chat.completions.create(
                        model=model, messages=msgs, temperature=temperature, response_format=response_format,
                        extra_body=extra,
                    ), timeout=self.router.settings.timeout_s)
            except (openai.BadRequestError, openai.NotFoundError) as e:
                if reasoning is not None:  # 服务商不支持 reasoning 参数：去掉后重试
                    log.warning("%s: reasoning param rejected (%s), retry without it", agent_node, e)
                    reasoning = None
                    continue
                if isinstance(e, openai.NotFoundError):
                    await self._record(agent_node, role, 0, 0, 0, t0, False, str(e)[:500])
                    raise StructuredOutputError(f"模型请求被拒绝：{e}") from e
                if response_format["type"] == "json_schema":
                    log.warning("%s: json_schema rejected (%s), fall back to json_object", agent_node, e)
                    response_format = {"type": "json_object"}
                    continue
                await self._record(agent_node, role, 0, 0, 0, t0, False, str(e)[:500])
                raise StructuredOutputError(f"模型请求被拒绝：{e}") from e
            except (TimeoutError, openai.RateLimitError, openai.APITimeoutError, openai.APIConnectionError, openai.InternalServerError, openai.APIResponseValidationError, json.JSONDecodeError) as e:  # JSONDecodeError：服务商只发了保活空白就断开，响应体不是 JSON
                transient += 1
                await self._record(agent_node, role, 0, 0, 0, t0, False, f"{type(e).__name__}: {e}"[:500])
                if transient > 3:
                    raise StructuredOutputError(f"模型服务暂时不可用：{type(e).__name__}") from e
                await asyncio.sleep(2 ** transient)
                continue
            usage = resp.usage
            tin = getattr(usage, "prompt_tokens", 0) or 0
            tout = getattr(usage, "completion_tokens", 0) or 0
            cost = getattr(usage, "cost", None)
            if cost is None and usage is not None and getattr(usage, "model_extra", None):
                cost = usage.model_extra.get("cost")
            cents = usd_to_cents(cost, self.settings.usd_cny_rate)
            content = (resp.choices[0].message.content or "") if resp.choices else ""
            try:
                obj = schema.model_validate_json(_strip(content))
                await self._record(agent_node, role, tin, tout, cents, t0, True, None)
                self.ledger.add(agent_node, tin, tout, 0, cents)
                return obj
            except (ValidationError, ValueError) as e:
                last_err = str(e)[:1500]
                await self._record(agent_node, role, tin, tout, cents, t0, False, "invalid output: " + last_err[:400])
                msgs = msgs + [
                    {"role": "assistant", "content": content[:6000]},
                    {"role": "user", "content": "上一次的输出不符合要求的 JSON 格式，错误如下：\n" + last_err
                     + "\n请修正后重新输出完整的 JSON 对象，只输出 JSON。"},
                ]
                attempt += 1
        raise StructuredOutputError(f"{agent_node} 连续 {max_retries + 1} 次输出格式不正确：{last_err[:300]}")

    async def _record(self, agent_node, role, tin, tout, cents, t0, ok, error):
        try:
            await self.record(CallRecord(
                job_id=self.job_id, story_id=self.story_id, agent_node=agent_node, kind="llm",
                model=("fake" if self.fake else self.router.model(role)), tokens_in=tin, tokens_out=tout,
                latency_ms=int((time.perf_counter() - t0) * 1000), cost_cents=cents, ok=ok, error=error,
            ))
        except Exception:  # 记录失败不能影响生成
            log.exception("record_call failed")
