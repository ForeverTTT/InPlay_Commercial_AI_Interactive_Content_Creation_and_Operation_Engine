"""生图客户端（工程架构设计 10.4）。按 IMAGE_PROVIDER（默认跟着 LLM_BACKEND）选服务商，接口都是 ImageClient。

- OpenRouter 的 /images 接口：同步返回 base64；input_references 最多 4 张（我们传 base64 data URL，因为没有公网图片地址）。
  实测单张 40–70 秒，所以画面系统要并行生成。
- OpenAI 的 /images/generations 和 /images/edits：见 OpenAIImageClient。
"""
from __future__ import annotations

import asyncio
import base64
import io
import logging
import math
import random
import time
from dataclasses import dataclass
from typing import Literal, Protocol

import httpx

from ..errors import QuotaExceeded, is_quota_error
from ..llm.cost import openai_image_cost

log = logging.getLogger("inplay.image")

Aspect = Literal["16:9", "3:4"]


@dataclass
class ImageResult:
    data: bytes
    content_type: str
    cost_usd: float
    model: str
    provider: str
    latency_ms: int


class ImageError(Exception):
    def __init__(self, message: str, *, retryable: bool = False):
        super().__init__(message)
        self.retryable = retryable


class ImageClient(Protocol):
    model: str
    provider: str

    async def generate(self, prompt: str, *, negative: str = "", refs: list[str] | None = None, seed: int = 0,
                       aspect: Aspect = "16:9") -> ImageResult: ...


def to_data_url(content_type: str, data: bytes) -> str:
    return f"data:{content_type};base64,{base64.b64encode(data).decode()}"


def _backoff(r: httpx.Response, attempt: int) -> float:
    """重试前等多久：服务商在 Retry-After 里说了就照办（最多 30 秒），否则 4 / 8 / 16 秒。"""
    try:
        return min(30.0, max(1.0, float(r.headers.get("retry-after", ""))))
    except ValueError:
        return 4.0 * 2 ** (attempt - 1)


def _with_negative(prompt: str, negative: str) -> str:
    return prompt + (f"\n避免：{negative}" if negative else "")


class _RetryingImageClient:
    """两家服务商共用的重试、退避、额度判断和计时；子类只负责发请求（_post）和取图（_parse）。"""

    provider = ""

    def __init__(self, base_url: str, api_key: str, model: str, headers: dict[str, str], timeout_s: float = 150):
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.headers = {"Authorization": f"Bearer {api_key}", **headers}
        self.timeout = timeout_s

    async def _post(self, c: httpx.AsyncClient, request: dict) -> httpx.Response:
        raise NotImplementedError

    def _parse(self, d: dict, request: dict) -> tuple[bytes, str, float]:
        """(图片, 类型, 美元成本)"""
        raise NotImplementedError

    def _drop_rejected(self, request: dict, msg: str) -> bool:
        """服务商拒绝某个可选参数时去掉它再试，返回是否去掉了。"""
        return False

    def _client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(timeout=self.timeout)

    async def _run(self, request: dict) -> ImageResult:
        last = None
        attempt = 0
        while attempt < 4:  # 失败返回 5xx 且不计费；限流 429 也退避后重试（并发高时偶尔会碰到）
            attempt += 1
            t0 = time.perf_counter()
            try:
                async with self._client() as c:
                    # 总时长上限（保活数据会让读超时失效）
                    r = await asyncio.wait_for(self._post(c, request), timeout=self.timeout)
            except (TimeoutError, httpx.TimeoutException, httpx.TransportError) as e:
                last = ImageError(f"生图服务连接失败：{type(e).__name__}", retryable=True)
                continue
            if r.status_code == 200:
                data, content_type, cost = self._parse(r.json(), request)
                return ImageResult(data, content_type, cost, request.get("model", self.model), self.provider,
                                   int((time.perf_counter() - t0) * 1000))
            msg = r.text[:300]
            try:
                msg = r.json().get("error", {}).get("message", msg)
            except (ValueError, AttributeError):  # 响应不是 JSON：用原始文本
                pass
            if is_quota_error(r.status_code, r.text[:500]):
                raise QuotaExceeded(msg)
            if r.status_code == 400 and self._drop_rejected(request, msg):
                attempt -= 1  # 去掉参数后重发，不算一次失败
                continue
            retryable = r.status_code >= 500 or r.status_code == 429
            last = ImageError(f"生图失败（{r.status_code}）：{msg}", retryable=retryable)
            if not retryable:
                break
            await asyncio.sleep(_backoff(r, attempt))
        raise last or ImageError("生图失败")


class OpenRouterImageClient(_RetryingImageClient):
    provider = "openrouter"

    async def generate(self, prompt, *, negative="", refs=None, seed=0, aspect="16:9") -> ImageResult:
        body: dict = {"model": self.model, "prompt": _with_negative(prompt, negative),
                      "aspect_ratio": aspect, "resolution": "1K", "seed": int(seed) % 2_147_483_647}
        if refs:
            body["input_references"] = [{"type": "image_url", "image_url": {"url": u}} for u in refs[:4]]
        return await self._run(body)

    async def _post(self, c, request):
        return await c.post(f"{self.base_url}/images", headers=self.headers, json=request)

    def _parse(self, d, request):
        item = d["data"][0]
        usage = d.get("usage") or {}
        return base64.b64decode(item["b64_json"]), item.get("media_type", "image/png"), float(usage.get("cost") or 0)


OPENAI_SIZES = {"16:9": "1536x1024", "3:4": "1024x1536"}  # OpenAI 只有这两种长方形；存库时 to_webp 居中裁成 16:9 / 3:4


def _from_data_url(url: str) -> tuple[str, bytes]:
    head, _, b64 = url.partition(",")
    ct = head.removeprefix("data:").split(";")[0] or "image/png"
    return ct, base64.b64decode(b64)


class OpenAIImageClient(_RetryingImageClient):
    """OpenAI 生图：无参考图用 /images/generations，有参考图用 /images/edits（上传头像，保持人物长相一致）。
    OpenAI 不支持种子，seed 参数忽略；头像和场景图用不同模型（头像是后续所有场景的参考，质量优先）。"""

    provider = "openai"

    def __init__(self, base_url: str, api_key: str, avatar_model: str, scene_model: str, quality: str = "medium",
                 timeout_s: float = 180):
        super().__init__(base_url, api_key, scene_model, {}, timeout_s)
        self.avatar_model = avatar_model
        self.quality = quality

    async def generate(self, prompt, *, negative="", refs=None, seed=0, aspect="16:9") -> ImageResult:
        request: dict = {"model": self.avatar_model if aspect == "3:4" else self.model,
                         "prompt": _with_negative(prompt, negative),
                         "size": OPENAI_SIZES.get(aspect, "1536x1024"), "quality": self.quality,
                         "output_format": "jpeg", "n": 1}
        if refs:
            request["input_fidelity"] = "high"
            request["_refs"] = [_from_data_url(u) for u in refs[:4]]
        return await self._run(request)

    async def _post(self, c, request):
        refs = request.get("_refs")
        fields = {k: v for k, v in request.items() if not k.startswith("_")}
        if not refs:
            return await c.post(f"{self.base_url}/images/generations", headers=self.headers, json=fields)
        files = [("image[]", (f"ref{i}.{ct.split('/')[-1]}", data, ct)) for i, (ct, data) in enumerate(refs)]
        return await c.post(f"{self.base_url}/images/edits", headers=self.headers,
                            data={k: str(v) for k, v in fields.items()}, files=files)

    def _drop_rejected(self, request, msg):
        m = msg.lower()
        for key in ("input_fidelity", "output_format", "quality"):
            if key in request and key in m:
                request.pop(key)
                return True
        return False

    def _parse(self, d, request):
        item = d["data"][0]
        fmt = request.get("output_format", "png")
        return (base64.b64decode(item["b64_json"]), f"image/{fmt}",
                openai_image_cost(request["model"], d.get("usage")))


class QwenImageClient:
    """通义千问生图（DashScope）。返回的是图片地址，下载后再交给原来的存库流程。参考图带不上就去掉重试。"""

    provider = "qwen"
    _SIZES = {"16:9": "1664*928", "3:4": "1104*1472"}

    def __init__(self, base_url: str, api_key: str, model: str = "qwen-image-3.0", timeout_s: float = 180):
        host = base_url.split("/compatible-mode")[0].rstrip("/")
        self.endpoint = host + "/api/v1/services/aigc/multimodal-generation/generation"
        self.api_key = api_key
        self.model = model
        self.timeout = timeout_s

    async def generate(self, prompt, *, negative="", refs=None, seed=0, aspect="16:9") -> ImageResult:
        content: list[dict] = [{"text": _with_negative(prompt, negative)}]
        for url in (refs or [])[:3]:
            content.insert(0, {"image": url})
        for _ in range(2):
            body = {"model": self.model,
                    "input": {"messages": [{"role": "user", "content": content}]},
                    "parameters": {"size": self._SIZES.get(aspect, "1664*928"), "watermark": False, "n": 1,
                                   "prompt_extend": False}}
            t0 = time.perf_counter()
            try:
                async with httpx.AsyncClient(timeout=self.timeout) as c:
                    r = await c.post(self.endpoint, headers={"Authorization": f"Bearer {self.api_key}",
                                                            "Content-Type": "application/json"}, json=body)
            except (httpx.TimeoutException, httpx.TransportError) as e:
                raise ImageError(f"生图服务连接失败：{type(e).__name__}", retryable=True) from e
            if r.status_code == 400 and len(content) > 1:
                content = [content[-1]]  # 参考图格式不被接受：只留文字再试一次
                continue
            if r.status_code != 200:
                msg = r.text[:300]
                try:
                    d = r.json()
                    err = d.get("error")
                    msg = (err.get("message") if isinstance(err, dict) else None) or d.get("message") or msg
                except ValueError:
                    pass
                raise ImageError(f"生图失败（{r.status_code}）：{msg}", retryable=r.status_code >= 500 or r.status_code == 429)
            url = ""
            for part in (((r.json().get("output") or {}).get("choices") or [{}])[0].get("message") or {}).get("content") or []:
                if isinstance(part, dict) and part.get("image"):
                    url = part["image"]
                    break
            if not url:
                raise ImageError("生图失败：没有返回图片")
            async with httpx.AsyncClient(timeout=60) as c:
                img = await c.get(url)
            if img.status_code != 200:
                raise ImageError(f"生图失败：图片下载失败（{img.status_code}）", retryable=True)
            ctype = img.headers.get("content-type", "image/png").split(";")[0]
            return ImageResult(img.content, ctype, 0.0, self.model, self.provider, int((time.perf_counter() - t0) * 1000))
        raise ImageError("生图失败")


class FakeImageClient:
    """按画风色调生成渐变图（IMAGE_PROVIDER=fake）。"""

    provider = "fake"
    model = "fake-gradient"

    def __init__(self, palette: list[str] | None = None, latency_s: float = 0.6):
        self.palette = palette or ["#1E2A38", "#3E5C6E", "#C8A464"]
        self.latency_s = latency_s

    async def generate(self, prompt, *, negative="", refs=None, seed=0, aspect="16:9") -> ImageResult:
        await asyncio.sleep(self.latency_s)
        t0 = time.perf_counter()
        data = await asyncio.to_thread(self._draw, seed, aspect)
        return ImageResult(data, "image/png", 0.0, self.model, self.provider, int((time.perf_counter() - t0) * 1000))

    def _draw(self, seed: int, aspect: Aspect) -> bytes:
        from PIL import Image, ImageDraw, ImageFilter

        w, h = (1280, 720) if aspect == "16:9" else (600, 800)
        rnd = random.Random(seed)
        cols = [tuple(int(c.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4)) for c in self.palette] or [(30, 42, 56)]
        a, b = rnd.choice(cols), rnd.choice(cols)
        img = Image.new("RGB", (w, h))
        px = img.load()
        ang = rnd.random() * math.pi
        ca, sa = math.cos(ang), math.sin(ang)
        for y in range(0, h, 4):
            for x in range(0, w, 4):
                t = ((x / w - 0.5) * ca + (y / h - 0.5) * sa) + 0.5
                t = min(1, max(0, t))
                c = tuple(int(a[i] * (1 - t) * 0.55 + b[i] * t * 0.55 + 12) for i in range(3))
                for dy in range(4):
                    for dx in range(4):
                        if x + dx < w and y + dy < h:
                            px[x + dx, y + dy] = c
        glow = Image.new("RGB", (w, h), (0, 0, 0))
        d = ImageDraw.Draw(glow)
        for _ in range(5):
            r = rnd.randint(w // 10, w // 4)
            cx, cy = rnd.randint(0, w), rnd.randint(0, h)
            col = rnd.choice(cols)
            d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=tuple(min(255, int(v * 0.7)) for v in col))
        glow = glow.filter(ImageFilter.GaussianBlur(radius=w // 12))
        img = Image.blend(img, glow, 0.35)
        buf = io.BytesIO()
        img.save(buf, "PNG")
        return buf.getvalue()


def make_image_client(settings, headers: dict[str, str], palette: list[str] | None = None) -> ImageClient:
    if settings.image_provider == "openrouter":
        return OpenRouterImageClient(settings.image_base_url or settings.base_url,
                                     settings.image_api_key or settings.api_key, settings.image_model, headers)
    if settings.image_provider == "openai":
        return OpenAIImageClient(settings.image_base_url or settings.base_url, settings.image_api_key or settings.api_key,
                                 settings.image_model_avatar, settings.image_model_scene, settings.image_quality)
    if settings.image_provider == "qwen":
        return QwenImageClient(settings.image_base_url or settings.base_url, settings.image_api_key or settings.api_key,
                               settings.image_model)
    return FakeImageClient(palette)
