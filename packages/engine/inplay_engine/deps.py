"""依赖容器（工程架构设计 10.2）。LangGraph 节点通过 config["configurable"]["deps"] 拿到它。"""
from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from collections.abc import Awaitable, Callable
from typing import Any

from langchain_core.runnables import RunnableConfig

from .contracts import GenerationSettings, Progress, StoryKnowledge
from .llm import CostLedger, LLMSettings, StructuredCaller
from .llm.embed import Embedder
from .orchestrator.flags import FeatureFlags
from .ports import AssetStore, Clock, EventSink, JobCancelled, StoryStore, SystemClock
from .tools.image import ImageClient
from .tools.moderation import Moderator
from .tools.prompts import PromptLibrary


@dataclass
class EngineDeps:
    store: StoryStore
    assets: AssetStore
    events: EventSink
    llm: StructuredCaller
    images: ImageClient
    moderation: Moderator
    prompts: PromptLibrary
    flags: FeatureFlags
    settings: LLMSettings
    job_id: str
    story_id: str
    clock: Clock = field(default_factory=SystemClock)
    ledger: CostLedger = field(default_factory=CostLedger)
    image_sem: asyncio.Semaphore = field(default_factory=lambda: asyncio.Semaphore(16))
    # 这个故事的生成参数（角色数、幕数、场景数……），worker 启动任务时从数据库读
    generation: GenerationSettings = field(default_factory=GenerationSettings)
    # 故事线流水线：graph_builder 每建好一幕调用一次（参数是已经建好的幕数），让场景写作提前开始
    on_act_built: Callable[[int], Awaitable[None]] | None = None
    # 参考头像的缓存（asset_id → (类型, 数据)）：同一个任务里每张头像只从数据库读一次
    ref_cache: dict[str, tuple[str, bytes]] = field(default_factory=dict)
    # 知识库模式（ToB）：worker 从 story_kbs 读出这个故事选中的知识点和来源段落；None = 普通故事，所有新增逻辑都不执行
    knowledge: StoryKnowledge | None = None
    embedder: Embedder | None = None

    def kb_text(self, level: str) -> str:
        return self.knowledge.text(level) if self.knowledge else ""

    def event(self, cls, **kw) -> Any:
        return cls(job_id=self.job_id, **kw)

    async def emit(self, cls, **kw) -> None:
        await self.events.emit(self.event(cls, **kw))

    async def progress(self, step: str, label: str, done: int = 0, total: int = 0) -> None:
        await self.store.update_progress(self.job_id, {"step": step, "label": label, "done": done, "total": total})
        await self.emit(Progress, step=step, label=label, done=done, total=total)

    async def check_cancelled(self) -> None:
        if await self.store.is_cancelled(self.job_id):
            raise JobCancelled(self.job_id)


def deps_of(config: RunnableConfig) -> EngineDeps:
    return config["configurable"]["deps"]
