"""模型路由（Agent 架构方案第 8 节）：按 LLM_BACKEND 选服务商（OpenAI / OpenRouter），服务商之间的差异只写在这里。

两家都是 OpenAI 兼容接口，调用代码（structured.py）共用；这里决定地址、Key、模型、请求头、额外参数、思考强度和成本算法。
切换方案见 doc/InPlay_模型切换方案.md。
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal

from .cost import openai_text_cost

ModelRole = Literal["strong", "mid", "cheap", "vision"]
ROLES: tuple[ModelRole, ...] = ("strong", "mid", "cheap", "vision")
BACKENDS = ("openai", "openrouter", "qwen")
REASONING_LEVELS = ("off", "low", "medium", "high", "default")

DEFAULT_MODELS: dict[str, dict[str, str]] = {
    "openai": {"strong": "gpt-5.5", "mid": "gpt-4.1", "cheap": "gpt-4.1-mini", "vision": "gpt-4.1-mini"},
    "openrouter": {
        "strong": "deepseek/deepseek-v4-pro",
        "mid": "deepseek/deepseek-v4-pro",  # 关闭思考后比 flash 快约一倍
        "cheap": "deepseek/deepseek-v4-flash",
        "vision": "qwen/qwen3-vl-30b-a3b-instruct",
    },
    "qwen": {"strong": "qwen-max", "mid": "qwen-plus", "cheap": "qwen-plus", "vision": "qwen-plus"},
}
# 思考模式：off / low / medium / high / default（服务商默认）。默认关闭：结构由 graph_validator / repairer 兜底，
# 思考会让结构化输出慢好几倍（LLM_REASONING_<ROLE> 可以改）
DEFAULT_REASONING = {"strong": "off", "mid": "off", "cheap": "off", "vision": "default"}
# 按节点覆盖思考强度：故事线规划和按幕建图决定路线长短（当前主要失败点），OpenAI 下多想一点
DEFAULT_NODE_REASONING: dict[str, dict[str, str]] = {
    "openai": {"plot_planner": "low", "graph_builder": "low"},
    "openrouter": {},
    "qwen": {},
}
DEFAULT_BASE_URL = {
    "openai": "https://api.openai.com/v1",
    "openrouter": "https://openrouter.ai/api/v1",
    "qwen": "https://dashscope.aliyuncs.com/compatible-mode/v1",
}
DEFAULT_IMAGE_CONCURRENCY = {"openai": 10, "openrouter": 16, "qwen": 4}


def _openai_reasoning_model(model: str) -> bool:
    """OpenAI 里支持 reasoning_effort 的模型（gpt-4.1 / gpt-4o 系列不支持，发了会 400）。"""
    m = model.lower()
    return m.startswith(("gpt-5", "gpt-6", "o1", "o3", "o4"))


def _parse_nodes(raw: str | None) -> dict[str, str]:
    """"plot_planner=low,graph_builder=low" → {...}；格式不对的项忽略。"""
    out: dict[str, str] = {}
    for part in (raw or "").split(","):
        k, _, v = part.partition("=")
        if k.strip() and v.strip() in REASONING_LEVELS:
            out[k.strip()] = v.strip()
    return out


@dataclass
class LLMSettings:
    provider: str = "fake"  # real / fake
    backend: str = "openai"  # openai / openrouter
    base_url: str = DEFAULT_BASE_URL["openai"]
    api_key: str = ""
    app_name: str = "InPlay"
    app_url: str = "http://localhost:3000"
    models: dict[str, str] = field(default_factory=lambda: dict(DEFAULT_MODELS["openai"]))
    reasoning: dict[str, str] = field(default_factory=lambda: dict(DEFAULT_REASONING))
    node_reasoning: dict[str, str] = field(default_factory=dict)
    image_provider: str = "fake"  # openai / openrouter / fake（auto 在 from_env 里解析成当前服务商）
    image_model: str = "qwen/qwen-image-2.1-turbo"  # OpenRouter 的生图模型
    image_model_avatar: str = "gpt-image-1.5"  # OpenAI：头像（3:4）；gpt-image-1 对这个 Key 已不可用
    image_model_scene: str = "gpt-image-1-mini"  # OpenAI：场景图（16:9）
    image_quality: str = "medium"  # OpenAI：low / medium / high
    image_base_url: str = ""  # 生图服务商的地址和 Key（文字、图片可以分属两家）；空 = 同文字
    image_api_key: str = ""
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
    # 向量化（知识库）：默认走 OpenAI Key，和文字服务商无关（OpenRouter 没有向量接口）
    embedding_model: str = "text-embedding-3-small"
    embedding_base_url: str = DEFAULT_BASE_URL["openai"]
    embedding_api_key: str = ""

    @classmethod
    def from_env(cls, env: dict) -> LLMSettings:
        backend = (env.get("LLM_BACKEND") or "openai").strip().lower()
        if backend not in BACKENDS:
            raise ValueError(f"LLM_BACKEND={backend} 不支持，只能是 openai、openrouter 或 qwen")
        p = backend.upper()  # OPENAI_ / OPENROUTER_

        def creds(b: str) -> tuple[str, str]:
            return env.get(f"{b.upper()}_BASE_URL") or DEFAULT_BASE_URL[b], env.get(f"{b.upper()}_API_KEY", "")

        base_url, api_key = creds(backend)
        image_provider = (env.get("IMAGE_PROVIDER") or "auto").strip().lower()
        if image_provider == "auto":
            image_provider = backend
        image_base_url, image_api_key = creds(image_provider) if image_provider in BACKENDS else ("", "")
        s = cls(
            provider=env.get("LLM_PROVIDER", "fake"),
            backend=backend,
            base_url=base_url,
            api_key=api_key,
            app_name=env.get("OPENROUTER_APP_NAME", "InPlay"),
            app_url=env.get("OPENROUTER_APP_URL", "http://localhost:3000"),
            models=dict(DEFAULT_MODELS[backend]),
            node_reasoning=dict(DEFAULT_NODE_REASONING[backend]),
            image_provider=image_provider,
            image_model=env.get("IMAGE_MODEL", cls.image_model),
            image_model_avatar=env.get("OPENAI_IMAGE_MODEL_AVATAR", cls.image_model_avatar),
            image_model_scene=env.get("OPENAI_IMAGE_MODEL_SCENE", cls.image_model_scene),
            image_quality=env.get("OPENAI_IMAGE_QUALITY", cls.image_quality),
            image_base_url=image_base_url,
            image_api_key=image_api_key,
            moderation_provider=env.get("MODERATION_PROVIDER", "fake"),
            usd_cny_rate=float(env.get("USD_CNY_RATE", 7.2)),
            timeout_s=float(env.get("LLM_TIMEOUT_S", 180)),
            max_concurrency=int(env.get("LLM_MAX_CONCURRENCY", 10)),
            image_concurrency=int(env.get("IMAGE_MAX_CONCURRENCY")
                                  or DEFAULT_IMAGE_CONCURRENCY.get(image_provider, 16)),
            stream=str(env.get("LLM_STREAM", "true")).lower() not in ("0", "false", "no"),
            first_token_s=float(env.get("LLM_FIRST_TOKEN_S", 25)),
            idle_s=float(env.get("LLM_IDLE_S", 30)),
            embedding_model=env.get("OPENAI_EMBEDDING_MODEL") or cls.embedding_model,
            embedding_base_url=creds("openai")[0],
            embedding_api_key=creds("openai")[1],
        )
        for role in ROLES:
            # 每个服务商一套模型名，免得切换后把 DeepSeek 的模型名发给 OpenAI；旧的 LLM_MODEL_* 算 OpenRouter 的
            legacy = backend == "openrouter"
            v = env.get(f"{p}_MODEL_{role.upper()}") or (legacy and env.get(f"LLM_MODEL_{role.upper()}"))
            if v:
                s.models[role] = v
            r = env.get(f"{p}_REASONING_{role.upper()}") or (legacy and env.get(f"LLM_REASONING_{role.upper()}"))
            if r in REASONING_LEVELS:
                s.reasoning[role] = r
        if env.get(f"{p}_REASONING_NODES") is not None:
            s.node_reasoning = _parse_nodes(env.get(f"{p}_REASONING_NODES"))
        if image_provider == "qwen":
            s.image_model = env.get("QWEN_IMAGE_MODEL") or "qwen-image-3.0"
        return s

    def reasoning_level(self, role: str, node: str | None = None) -> str:
        """按节点覆盖优先；节点名可以写全名（story.plot_planner）或去掉系统前缀（plot_planner）。"""
        for name in (node, (node or "").rsplit(".", 1)[-1]):
            if name and name in self.node_reasoning:
                return self.node_reasoning[name]
        return self.reasoning.get(role, "default")

    def reasoning_body(self, role: str, node: str | None = None) -> dict | None:
        """OpenRouter 的 reasoning 参数。"""
        r = self.reasoning_level(role, node)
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
        """OpenRouter 用来在用量记录里显示应用名；OpenAI 不需要。"""
        if self.settings.backend != "openrouter":
            return {}
        return {"HTTP-Referer": self.settings.app_url, "X-Title": self.settings.app_name}

    def request_options(self, role: ModelRole, node: str | None = None) -> dict[str, Any]:
        """这次请求除 model / messages / response_format 之外要带的参数（服务商差异都在这里）。"""
        s = self.settings
        if s.backend == "openrouter":
            # sort=throughput：同一个模型有多家服务商，优先发给吞吐高的（卡住重试时也换到更快的）；
            # require_parameters：只发给支持结构化输出的服务商
            extra: dict[str, Any] = {"provider": {"require_parameters": True, "sort": "throughput"},
                                     "usage": {"include": True}}
            body = s.reasoning_body(role, node)
            if body is not None:
                extra["reasoning"] = body
            return {"extra_body": extra}
        if s.backend == "qwen":
            # 千问 3 默认会先思考，结构化 JSON 会空着或变慢。关掉；旧模型不认这个参数时由调用方去掉重试
            return {"extra_body": {"enable_thinking": False}}
        out: dict[str, Any] = {}
        level = s.reasoning_level(role, node)
        if _openai_reasoning_model(self.model(role)) and level != "default":
            out["reasoning_effort"] = "none" if level == "off" else level
        return out

    def cost_usd(self, model: str, usage: Any, reported: float | None) -> float | None:
        """OpenRouter 在返回里直接给成本；OpenAI 不给，按价格表和 token 数算。"""
        if self.settings.backend == "openrouter":
            return reported
        return openai_text_cost(model, usage)
