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


RESUME_WINDOW = "10 minutes"  # 只自动补跑这么久以内中断的任务
EXPIRED_ERROR = "任务中断太久，已停止（不再自动重跑，避免产生费用），请重新生成"


async def reconcile_jobs(ctx) -> int:
    """worker 挂了（心跳超过 3 分钟没更新）→ 重投（最多 2 次）或失败；排队超过 2 分钟没被执行 → 重新投递。

    只补跑最近 RESUME_WINDOW 内中断的任务：更早的（例如上次关掉终端后隔了几天才再启动）直接标记失败，
    否则一启动就会用真实模型把旧任务重跑一遍、产生费用。
    """
    pool, arq = ctx["pool"], ctx["arq"]
    rows = await pool.fetch(f"""
      with t as (select id, attempts < 2 and coalesce(heartbeat_at, started_at) > now() - interval '{RESUME_WINDOW}' as resume
                 from generation_jobs
                 where status = 'running' and coalesce(heartbeat_at, started_at) < now() - interval '3 minutes')
      update generation_jobs j set status = case when t.resume then 'queued'::job_status else 'failed'::job_status end,
        error = case when t.resume then j.error when j.attempts >= 2 then '任务中断了，请再试一次' else $1 end,
        finished_at = case when t.resume then null else now() end
      from t where j.id = t.id
      returning j.id, j.system, j.status, j.attempts""", EXPIRED_ERROR)
    expired = await pool.fetch(f"""
      update generation_jobs set status = 'failed', error = $1, finished_at = now()
      where status = 'queued' and created_at < now() - interval '{RESUME_WINDOW}' returning id""", EXPIRED_ERROR)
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
    # 知识库处理中断（worker 重启）：标记失败，作者点"重新处理"再跑（不自动重跑，避免产生费用）
    await pool.execute("""update knowledge_bases set status = 'failed', error = '处理中断了，请点"重新处理"'
                          where status = 'indexing' and updated_at < now() - interval '15 minutes'""")
    if n or rows or expired:
        log.info("reconcile_jobs: requeued %s, failed %s", n,
                 sum(1 for r in rows if r["status"] == "failed") + len(expired))
    return n
