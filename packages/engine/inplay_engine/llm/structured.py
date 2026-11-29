"""统一的结构化调用（Agent 架构方案第 2 节）。

- 经 OpenAI 兼容接口调用（OpenAI 或 OpenRouter，按 LLM_BACKEND；服务商差异由 router.request_options 给出）；
  response_format 用 json_schema；服务商拒绝 json_schema 时退回 json_object + 提示词里的 schema；
  拒绝可选参数（思考强度、temperature）时去掉后重试。
- Pydantic 校验失败时，把错误喂回模型重试，最多 max_retries 次；仍失败抛 StructuredOutputError。
- 默认流式调用：first_token_s 秒内没有第一个字、或输出中途停顿超过 idle_s 秒，判定服务商卡住，马上重发
  （以前只有 120 秒总超时，卡住的调用要白等两分钟）。
- 额度用完（402 / 403 Key limit / OpenAI 429 insufficient_quota）抛 QuotaExceeded，整个任务停下。
- 无论成败都记录 llm_calls（tokens、命中缓存的 tokens、耗时、成本）。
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

from ..errors import QuotaExceeded, is_quota_error
from ..ports import CallRecord
from .cost import CostLedger, usd_to_cents
from .fake import FakeLLM
from .router import LLMRouter, ModelRole

T = TypeVar("T", bound=BaseModel)
log = logging.getLogger("inplay.llm")

_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$", re.MULTILINE)


class StructuredOutputError(Exception):
    pass


class StallError(TimeoutError):
    """流式调用卡住：太久没有收到输出。按暂时性错误处理，马上重发。"""


def _usage_numbers(usage) -> tuple[int, int, int, float | None]:
    """(输入 token, 输出 token, 命中缓存的输入 token, 美元成本)；兼容 OpenAI 和 OpenRouter 的 usage 写法。"""
    if usage is None:
        return 0, 0, 0, None
    tin = getattr(usage, "prompt_tokens", 0) or 0
    tout = getattr(usage, "completion_tokens", 0) or 0
    extra = getattr(usage, "model_extra", None) or {}
    details = getattr(usage, "prompt_tokens_details", None) or extra.get("prompt_tokens_details")
    cached = (details.get("cached_tokens") if isinstance(details, dict) else getattr(details, "cached_tokens", 0)) or 0
    cost = getattr(usage, "cost", None)
    if cost is None:
        cost = extra.get("cost")
    return tin, tout, int(cached), cost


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


def _drop_optional(opts: dict[str, Any], temperature: float | None, message: str) -> str | None:
    """请求被拒时，去掉一个可选参数（就地修改 opts），返回去掉的参数名；没有可去的返回 None。
    先去报错里点名的参数，否则先去思考强度（以前的行为：服务商不支持 reasoning 时去掉重试）。"""
    if temperature is not None and "temperature" in message:
        return "temperature"
    if "reasoning_effort" in opts:
        opts.pop("reasoning_effort")
        return "reasoning_effort"
    extra = opts.get("extra_body") or {}
    if "reasoning" in extra:
        opts["extra_body"] = {k: v for k, v in extra.items() if k != "reasoning"}
        return "reasoning"
    if "enable_thinking" in message and "enable_thinking" in extra:
        rest = {k: v for k, v in extra.items() if k != "enable_thinking"}
        if rest:
            opts["extra_body"] = rest
        else:
            opts.pop("extra_body", None)
        return "enable_thinking"
    return None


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
        return await self._call_real(role, schema, messages, node, agent_node, temperature, max_retries)

    async def _stream(self, **kw) -> tuple[str, Any]:
        """流式请求：返回 (完整文本, usage)。第一个字超过 first_token_s、两段输出间隔超过 idle_s、
        总时长超过 timeout_s 都抛 StallError。服务商的保活注释不算输出，SDK 会直接跳过。"""
        s = self.settings
        loop = asyncio.get_running_loop()
        start = loop.time()
        stream = await asyncio.wait_for(
            self.client.chat.completions.create(**kw, stream=True, stream_options={"include_usage": True}),
            timeout=s.first_token_s)
        parts: list[str] = []
        usage = None
        progressed = False
        it = stream.__aiter__()
        try:
            while True:
                left = s.timeout_s - (loop.time() - start)
                if left <= 0:
                    raise StallError(f"总时长超过 {s.timeout_s:.0f} 秒")
                wait = min(s.idle_s if progressed else s.first_token_s, left)
                try:
                    chunk = await asyncio.wait_for(it.__anext__(), timeout=wait)
                except StopAsyncIteration:
                    break
                except TimeoutError as e:
                    raise StallError(f"{wait:.0f} 秒没有新的输出" if progressed else f"{wait:.0f} 秒没有开始输出") from e
                if getattr(chunk, "usage", None):
                    usage = chunk.usage
                for ch in chunk.choices or []:
                    d = ch.delta
                    if d is None:
                        continue
                    if d.content:
                        parts.append(d.content)
                        progressed = True
                    elif (getattr(d, "model_extra", None) or {}).get("reasoning"):
                        progressed = True  # 思考中的输出也算在动
        finally:
            try:
                await stream.close()
            except Exception:  # noqa: BLE001
                pass
        return "".join(parts), usage

    async def _request(self, **kw) -> tuple[str, Any]:
        """一次请求（流式或非流式）；额度用完转成 QuotaExceeded。"""
        try:
            if self.settings.stream:
                return await self._stream(**kw)
            # 非流式：总时长上限（OpenRouter 生成期间会持续发送保活注释，HTTP 读超时永远不会触发）
            resp = await asyncio.wait_for(self.client.chat.completions.create(**kw), timeout=self.settings.timeout_s)
            return ((resp.choices[0].message.content or "") if resp.choices else ""), resp.usage
        except openai.APIStatusError as e:
            if is_quota_error(e.status_code, str(e)):
                raise QuotaExceeded(str(e)) from e
            raise

    async def _call_real(self, role, schema, messages, node, agent_node, temperature, max_retries):
        js = schema.model_json_schema()
        schema_text = json.dumps(js, ensure_ascii=False)
        msgs = [dict(m) for m in messages]
        # 千问用 json_object 时会检查 messages 里有没有小写单词 json，大写 JSON 不算
        hint = ("\n\n只输出一个 json 对象，不要输出任何解释或 Markdown。json 必须符合下面的 schema：\n" + schema_text)

        def add_schema_hint() -> None:
            # 结构化输出（json_schema）可用时 schema 已经随 response_format 发送，不再重复拼进提示词（省 token，
            # ToB 技术设计 12.2 第 8 条）；服务商不支持 json_schema、退回 json_object 时才拼
            if "只输出一个 json 对象" in json.dumps(msgs, ensure_ascii=False):
                return
            if msgs and msgs[0]["role"] == "system":
                msgs[0]["content"] += hint
            else:
                msgs.insert(0, {"role": "system", "content": hint.strip()})
        response_format: dict[str, Any] = {
            "type": "json_schema",
            "json_schema": {"name": schema.__name__, "schema": js, "strict": False},
        }
        if self.settings.backend == "qwen":
            response_format = {"type": "json_object"}
            add_schema_hint()
        model = self.router.model(role)
        opts = self.router.request_options(role, node)
        temp: float | None = temperature
        last_err = ""
        attempt = 0
        transient = 0
        while attempt <= max_retries:
            t0 = time.perf_counter()
            try:
                kw: dict[str, Any] = {**opts, "model": model, "messages": msgs, "response_format": response_format}
                if temp is not None:
                    kw["temperature"] = temp
                async with self.sem:
                    content, usage = await self._request(**kw)
            except QuotaExceeded:
                await self._record(agent_node, role, 0, 0, 0, t0, False, "quota exceeded")
                raise
            except (openai.BadRequestError, openai.NotFoundError) as e:
                dropped = _drop_optional(opts, temp, str(e))
                if dropped:  # 服务商不支持某个可选参数：去掉后重试
                    log.warning("%s: %s rejected (%s), retry without it", agent_node, dropped, e)
                    if dropped == "temperature":
                        temp = None
                    continue
                if isinstance(e, openai.NotFoundError):
                    await self._record(agent_node, role, 0, 0, 0, t0, False, str(e)[:500])
                    raise StructuredOutputError(f"模型请求被拒绝：{e}") from e
                if response_format["type"] == "json_schema":
                    log.warning("%s: json_schema rejected (%s), fall back to json_object", agent_node, e)
                    response_format = {"type": "json_object"}
                    add_schema_hint()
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
            except openai.APIError as e:
                # 千问有时把 400 收成普通 APIError，走不到上面的 BadRequest 分支
                if not (str(e).startswith("<400>") or getattr(e, "status_code", None) == 400):
                    raise
                if response_format["type"] == "json_schema" or "json" not in json.dumps(msgs, ensure_ascii=False):
                    log.warning("%s: json format rejected (%s), retry with json in the prompt", agent_node, e)
                    response_format = {"type": "json_object"}
                    add_schema_hint()
                    continue
                await self._record(agent_node, role, 0, 0, 0, t0, False, str(e)[:500])
                raise StructuredOutputError(f"模型请求被拒绝：{e}") from e
            tin, tout, cached, cost = _usage_numbers(usage)
            cost = self.router.cost_usd(model, usage, cost)
            cents = usd_to_cents(cost, self.settings.usd_cny_rate)
            try:
                obj = schema.model_validate_json(_strip(content))
                await self._record(agent_node, role, tin, tout, cents, t0, True, None, cached)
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

    async def _record(self, agent_node, role, tin, tout, cents, t0, ok, error, cached: int = 0):
        try:
            await self.record(CallRecord(
                job_id=self.job_id, story_id=self.story_id, agent_node=agent_node, kind="llm",
                model=("fake" if self.fake else self.router.model(role)), tokens_in=tin, tokens_out=tout,
                latency_ms=int((time.perf_counter() - t0) * 1000), cost_cents=cents, ok=ok, error=error,
                tokens_cached=cached,
            ))
        except Exception:  # 记录失败不能影响生成
            log.exception("record_call failed")
