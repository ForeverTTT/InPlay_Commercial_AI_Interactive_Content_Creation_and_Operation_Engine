"""生图客户端（工程架构设计 10.4）。

OpenRouter 的 /images 接口：同步返回 base64；input_references 最多 4 张（我们传 base64 data URL，因为没有公网图片地址）。
实测单张 40–70 秒，所以画面系统要并行生成。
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


class OpenRouterImageClient:
    provider = "openrouter"

    def __init__(self, base_url: str, api_key: str, model: str, headers: dict[str, str], timeout_s: float = 150):
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.headers = {"Authorization": f"Bearer {api_key}", **headers}
        self.timeout = timeout_s

    async def generate(self, prompt, *, negative="", refs=None, seed=0, aspect="16:9") -> ImageResult:
        body: dict = {"model": self.model, "prompt": prompt + (f"\n避免：{negative}" if negative else ""),
                      "aspect_ratio": aspect, "resolution": "1K", "seed": int(seed) % 2_147_483_647}
        if refs:
            body["input_references"] = [{"type": "image_url", "image_url": {"url": u}} for u in refs[:4]]
        last = None
        for attempt in range(3):  # 失败返回 502 且不计费；限流 429 也退避后重试
            t0 = time.perf_counter()
            try:
                async with httpx.AsyncClient(timeout=self.timeout) as c:
                    # 总时长上限（保活数据会让读超时失效）
                    r = await asyncio.wait_for(c.post(f"{self.base_url}/images", headers=self.headers, json=body),
                                               timeout=self.timeout)
            except (TimeoutError, httpx.TimeoutException, httpx.TransportError) as e:
                last = ImageError(f"生图服务连接失败：{type(e).__name__}", retryable=True)
                continue
            if r.status_code == 200:
                d = r.json()
                item = d["data"][0]
                usage = d.get("usage") or {}
                return ImageResult(base64.b64decode(item["b64_json"]), item.get("media_type", "image/png"),
                                   float(usage.get("cost") or 0), self.model, self.provider,
                                   int((time.perf_counter() - t0) * 1000))
            msg = r.text[:300]
            try:
                msg = r.json().get("error", {}).get("message", msg)
            except ValueError:  # 响应不是 JSON：用原始文本
                pass
            if is_quota_error(r.status_code, msg):
                raise QuotaExceeded(msg)
            retryable = r.status_code >= 500 or r.status_code == 429
            last = ImageError(f"生图失败（{r.status_code}）：{msg}", retryable=retryable)
            if not retryable:
                break
            await asyncio.sleep(3 * (attempt + 1))
        raise last or ImageError("生图失败")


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
        return OpenRouterImageClient(settings.base_url, settings.api_key, settings.image_model, headers)
    return FakeImageClient(palette)
