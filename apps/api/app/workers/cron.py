"""定时任务（数据库设计第 15 节）：全部由 arq cron 调度，只在 FastWorker 里注册一次。"""
from __future__ import annotations

import logging

from inplay_engine.contracts import BULK_SYSTEMS

log = logging.getLogger("inplay.cron")


async def mark_dropped(ctx) -> int:
    """playing 且 30 分钟没有新事件的局 → dropped，结束时间设为最后一次事件时间。"""
    n = await ctx["pool"].fetchval("""
      with u as (update play_sessions set status = 'dropped', ended_at = last_event_at,
                   duration_ms = (extract(epoch from (last_event_at - started_at)) * 1000)::int
                 where status = 'playing' and last_event_at < now() - interval '30 minutes' returning 1)
      select count(*) from u""")
    if n:
        log.info("mark_dropped: %s sessions", n)
    return n


async def reconcile_jobs(ctx) -> int:
    """worker 挂了（心跳超过 3 分钟没更新）→ 重投（最多 2 次）或失败；排队超过 2 分钟没被执行 → 重新投递。"""
    pool, arq = ctx["pool"], ctx["arq"]
    rows = await pool.fetch("""
      update generation_jobs set status = case when attempts < 2 then 'queued'::job_status else 'failed'::job_status end,
        error = case when attempts < 2 then error else '任务中断了，请再试一次' end,
        finished_at = case when attempts < 2 then null else now() end
      where status = 'running' and coalesce(heartbeat_at, started_at) < now() - interval '3 minutes'
      returning id, system, status, attempts""")
    stale = await pool.fetch("""select id, system, attempts from generation_jobs
                                where status = 'queued' and updated_at < now() - interval '2 minutes'""")
    n = 0
    requeue = [r for r in rows if r["status"] == "queued"] + list(stale)
    for r in requeue:
        queue = "arq:bulk" if r["system"] in BULK_SYSTEMS else "arq:fast"
        await pool.execute("update generation_jobs set updated_at = now() where id = $1", r["id"])
        await arq.enqueue_job("run_job", str(r["id"]), _job_id=f"{r['id']}:reconcile:{r['attempts']}:{n}",
                              _queue_name=queue)
        n += 1
    if n or rows:
        log.info("reconcile_jobs: requeued %s, failed %s", n, sum(1 for r in rows if r["status"] == "failed"))
    return n
