"""向量化（ToB 技术设计 3.4）：知识库段落、知识点、场景检索的查询文本。

- 真实模式：OpenAI text-embedding-3-small（1536 维），走 OPENAI_API_KEY；每批最多 256 条，暂时性错误退避重试。
- 示例模式（LLM_PROVIDER=fake）：不调用接口，用文字的字符二元组哈希出确定性的单位向量
  （相同文字得到相同向量，字面相近的文字向量也相近），测试可复现、不花钱。
- 缓存由调用方负责（embedding_cache 表），这里只管调用和记账。
"""
from __future__ import annotations

import asyncio
import hashlib
import logging
import math
import time
from collections.abc import Awaitable, Callable

import openai

from ..errors import QuotaExceeded, is_quota_error
from ..ports import CallRecord
from .cost import OPENAI_EMBEDDING_PRICES, usd_to_cents
from .router import LLMSettings

log = logging.getLogger("inplay.embed")
DIM = 1536
BATCH = 256


def text_hash(model: str, text: str) -> str:
    return hashlib.sha256(f"{model}\n{text}".encode()).hexdigest()


def fake_vector(text: str) -> list[float]:
    v = [0.0] * DIM
    t = "".join(text.split())
    grams = [t[i:i + 2] for i in range(max(1, len(t) - 1))] or [t]
    for g in grams:
        h = int.from_bytes(hashlib.md5(g.encode()).digest()[:4], "little")
        v[h % DIM] += 1.0 if (h >> 31) & 1 else -1.0
    n = math.sqrt(sum(x * x for x in v)) or 1.0
    return [x / n for x in v]


def cosine(a: list[float] | None, b: list[float] | None) -> float:
    if not a or not b:
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a)) or 1.0
    nb = math.sqrt(sum(y * y for y in b)) or 1.0
    return dot / (na * nb)


class Embedder:
    def __init__(self, settings: LLMSettings, *, record: Callable[[CallRecord], Awaitable[None]] | None = None,
                 job_id: str | None = None, story_id: str | None = None):
        self.settings = settings
        self.fake = settings.provider == "fake"
        self.model = "fake-embedding" if self.fake else settings.embedding_model
        self.record = record
        self.job_id, self.story_id = job_id, story_id
        self.calls = 0  # 实际调用接口的次数（测试用：缓存命中时不应增加）
        self._client: openai.AsyncOpenAI | None = None

    @property
    def client(self) -> openai.AsyncOpenAI:
        if self._client is None:
            self._client = openai.AsyncOpenAI(base_url=self.settings.embedding_base_url,
                                              api_key=self.settings.embedding_api_key or "missing",
                                              timeout=60, max_retries=0)
        return self._client

    async def embed(self, texts: list[str], node: str = "knowledge.embed") -> list[list[float]]:
        out: list[list[float]] = []
        for i in range(0, len(texts), BATCH):
            out += await self._batch(texts[i:i + BATCH], node)
        return out

    async def _batch(self, texts: list[str], node: str) -> list[list[float]]:
        if not texts:
            return []
        self.calls += 1
        if self.fake:
            return [fake_vector(t) for t in texts]
        t0 = time.perf_counter()
        for attempt in range(4):
            try:
                resp = await self.client.embeddings.create(model=self.model, input=texts)
                tokens = getattr(resp.usage, "prompt_tokens", 0) or 0
                usd = tokens / 1e6 * OPENAI_EMBEDDING_PRICES.get(self.model, 0.0)
                await self._record(node, tokens, usd_to_cents(usd, self.settings.usd_cny_rate), t0, True, None)
                return [d.embedding for d in sorted(resp.data, key=lambda d: d.index)]
            except openai.APIStatusError as e:
                if is_quota_error(e.status_code, str(e)):
                    await self._record(node, 0, 0, t0, False, "quota exceeded")
                    raise QuotaExceeded(str(e)) from e
                if e.status_code not in (408, 409, 429, 500, 502, 503, 504) or attempt == 3:
                    await self._record(node, 0, 0, t0, False, str(e)[:500])
                    raise
            except (openai.APIConnectionError, openai.APITimeoutError) as e:
                if attempt == 3:
                    await self._record(node, 0, 0, t0, False, str(e)[:500])
                    raise
            await asyncio.sleep(4 * 2 ** attempt)
        raise RuntimeError("unreachable")

    async def _record(self, node, tokens, cents, t0, ok, error):
        if self.record is None:
            return
        try:
            await self.record(CallRecord(job_id=self.job_id, story_id=self.story_id, agent_node=node, kind="llm",
                                         model=self.model, tokens_in=tokens, tokens_out=0,
                                         latency_ms=int((time.perf_counter() - t0) * 1000), cost_cents=cents,
                                         ok=ok, error=error))
        except Exception:  # noqa: BLE001
            log.exception("record embedding call failed")
