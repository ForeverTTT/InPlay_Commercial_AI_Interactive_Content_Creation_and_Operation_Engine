"""arq WorkerSettings（工程架构设计 9.1）。

两个进程分别监听 bulk 和 fast，避免慢任务堵住快任务；cron 只在 FastWorker 里注册一次。
启动：uv run arq app.workers.settings.BulkWorker / FastWorker
"""
from __future__ import annotations

import asyncio

from arq import create_pool
from arq.connections import RedisSettings
from arq.cron import cron
from redis.asyncio import Redis

from ..core import watchdog
from ..core.config import get_settings
from ..core.logging import setup_logging
from ..db.session import RetryingPool
from ..db.session import create_pool as create_db_pool
from ..db.session import keep_warm
from .cron import mark_dropped, reconcile_jobs
from .generation import run_job, run_kb_index

_settings = get_settings()
REDIS = RedisSettings.from_dsn(_settings.redis_url)


async def startup(ctx):
    setup_logging()
    watchdog.start()
    s = get_settings()
    ctx["pool"] = RetryingPool(await create_db_pool(s.worker_dsn, min_size=3, max_size=3))
    ctx["warm"] = asyncio.create_task(keep_warm(ctx["pool"], 3))  # 连接保持活跃，任务开始时不用重新连接
    ctx["redis"] = Redis.from_url(s.redis_url)
    ctx["arq"] = await create_pool(REDIS)


async def startup_fast(ctx):
    await startup(ctx)
    await reconcile_jobs(ctx)  # worker 启动时也对一次账


async def shutdown(ctx):
    if ctx.get("warm"):
        ctx["warm"].cancel()
    await ctx["arq"].aclose()
    await ctx["redis"].aclose()
    await ctx["pool"].close()


class BulkWorker:
    functions = [run_job, run_kb_index]
    queue_name = "arq:bulk"
    redis_settings = REDIS
    max_jobs = 2
    job_timeout = 15 * 60
    max_tries = 1
    keep_result = 60
    on_startup = startup
    on_shutdown = shutdown
    handle_signals = False


class FastWorker:
    functions = [run_job]
    queue_name = "arq:fast"
    redis_settings = REDIS
    max_jobs = 4
    job_timeout = 3 * 60
    max_tries = 1
    keep_result = 60
    on_startup = startup_fast
    on_shutdown = shutdown
    handle_signals = False
    cron_jobs = [
        cron(mark_dropped, minute=set(range(0, 60, 5)), run_at_startup=False),
        cron(reconcile_jobs, minute=set(range(0, 60, 5)), run_at_startup=False),
    ]
