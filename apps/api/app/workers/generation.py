"""arq 任务函数：每个生成任务由 run_job 按 generation_jobs.system 分派到 orchestrator.runs（工程架构设计 9.1）。"""
from __future__ import annotations

from .runner import run_job as _run


async def run_job(ctx, job_id: str) -> None:
    await _run(ctx["pool"], ctx["redis"], ctx["arq"], job_id)
