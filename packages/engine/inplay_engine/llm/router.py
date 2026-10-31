"""模型路由（Agent 架构方案第 8 节）：所有模型都经 OpenRouter 调用。"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

ModelRole = Literal["strong", "mid", "cheap", "vision"]


@dataclass
class LLMSettings:
    provider: str = "fake"  # real / fake
    base_url: str = "https://openrouter.ai/api/v1"
    api_key: str = ""
    app_name: str = "InPlay"
    app_url: str = "http://localhost:3000"
    models: dict[str, str] = field(default_factory=lambda: {
        "strong": "deepseek/deepseek-v4-pro",
        "mid": "deepseek/deepseek-v4-pro",  # 关闭思考后比 flash 快约一倍
        "cheap": "deepseek/deepseek-v4-flash",
        "vision": "qwen/qwen3-vl-30b-a3b-instruct",
    })
    # 思考模式：off / low / medium / high / default（服务商默认）。deepseek-v4-pro 默认会隐藏地思考，
    # 结构化输出慢 3 倍左右；结构由 graph_validator / repairer 兜底，所以默认关闭（LLM_REASONING_<ROLE> 可以改）
    reasoning: dict[str, str] = field(default_factory=lambda: {"strong": "off", "mid": "off", "cheap": "off", "vision": "default"})
    image_provider: str = "fake"  # openrouter / fake
    image_model: str = "qwen/qwen-image-2.1-turbo"
    moderation_provider: str = "fake"  # llm / keyword / fake
    usd_cny_rate: float = 7.2
    max_concurrency: int = 10   # 一个任务里同时进行的文字调用数（LLM_MAX_CONCURRENCY）
    image_concurrency: int = 16  # 一个任务里同时进行的生图数（IMAGE_MAX_CONCURRENCY）
    timeout_s: float = 180.0     # 单次模型调用的总时长上限（秒）
    # 流式调用时的卡住检测：first_token_s 秒内没有收到第一个字、或两段输出之间超过 idle_s 秒，就判定服务商卡住，
    # 立刻重发（以前要等满 120 秒总超时）
    stream: bool = True
    first_token_s: float = 25.0
    idle_s: float = 30.0
    fake_latency_s: float = 0.35

    @classmethod
    def from_env(cls, env: dict) -> LLMSettings:
        s = cls(
            provider=env.get("LLM_PROVIDER", "fake"),
            base_url=env.get("OPENROUTER_BASE_URL", cls.base_url),
            api_key=env.get("OPENROUTER_API_KEY", ""),
            app_name=env.get("OPENROUTER_APP_NAME", "InPlay"),
            app_url=env.get("OPENROUTER_APP_URL", "http://localhost:3000"),
            image_provider=env.get("IMAGE_PROVIDER", "fake"),
            image_model=env.get("IMAGE_MODEL", cls.image_model),
            moderation_provider=env.get("MODERATION_PROVIDER", "fake"),
            usd_cny_rate=float(env.get("USD_CNY_RATE", 7.2)),
            timeout_s=float(env.get("LLM_TIMEOUT_S", 180)),
            max_concurrency=int(env.get("LLM_MAX_CONCURRENCY", 10)),
            image_concurrency=int(env.get("IMAGE_MAX_CONCURRENCY", 16)),
            stream=str(env.get("LLM_STREAM", "true")).lower() not in ("0", "false", "no"),
            first_token_s=float(env.get("LLM_FIRST_TOKEN_S", 25)),
            idle_s=float(env.get("LLM_IDLE_S", 30)),
        )
        for role in ("strong", "mid", "cheap", "vision"):
            v = env.get(f"LLM_MODEL_{role.upper()}")
            if v:
                s.models[role] = v
            r = env.get(f"LLM_REASONING_{role.upper()}")
            if r in ("off", "low", "medium", "high", "default"):
                s.reasoning[role] = r
        return s

    def reasoning_body(self, role: str) -> dict | None:
        r = self.reasoning.get(role, "default")
        if r == "off":
            return {"enabled": False}
        if r in ("low", "medium", "high"):
            return {"effort": r}
        return None


class LLMRouter:
    def __init__(self, settings: LLMSettings):
        self.settings = settings

    def model(self, role: ModelRole) -> str:
        return self.settings.models[role]

    @property
    def headers(self) -> dict[str, str]:
        return {"HTTP-Referer": self.settings.app_url, "X-Title": self.settings.app_name}
