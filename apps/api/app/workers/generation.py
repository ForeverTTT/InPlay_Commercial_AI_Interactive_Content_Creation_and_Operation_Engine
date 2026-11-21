"""arq 任务函数：每个生成任务由 run_job 按 generation_jobs.system 分派到 orchestrator.runs（工程架构设计 9.1）。"""
from __future__ import annotations

from .runner import run_job as _run


async def run_job(ctx, job_id: str) -> None:
    await _run(ctx["pool"], ctx["redis"], ctx["arq"], job_id)


async def run_kb_index(ctx, kb_id: str) -> None:
    """知识库处理（ToB 技术设计第 3 节）：解析 → 分块 → 向量化 → 知识点总结。同一知识库同时只跑一个。"""
    from ..core.config import get_settings
    from ..services import knowledge

    s = get_settings()
    lock = f"{s.redis_prefix}:lock:kb:{kb_id}"
    if not await ctx["redis"].set(lock, "1", nx=True, px=15 * 60 * 1000):
        await ctx["arq"].enqueue_job("run_kb_index", kb_id, _queue_name="arq:bulk", _defer_by=15)
        return
    try:
        await knowledge.run_index(ctx["pool"], kb_id, s.llm)
    finally:
        await ctx["redis"].delete(lock)
