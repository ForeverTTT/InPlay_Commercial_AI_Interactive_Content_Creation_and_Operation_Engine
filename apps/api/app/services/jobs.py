"""JobService：投递生成任务（工程架构设计 8.4、9.1）。

插 generation_jobs（唯一索引冲突 → job_already_running）→ 投进 arq 的 fast 或 bulk 队列（_job_id = job.id，arq 去重）。
Redis 不可用时任务行保留为 queued，由 reconcile_jobs 补投。
"""
from __future__ import annotations

import logging

import asyncpg
from inplay_engine.contracts import BULK_SYSTEMS

from ..core.errors import AppError

log = logging.getLogger("inplay.jobs")

FAST_QUEUE = "arq:fast"
BULK_QUEUE = "arq:bulk"

JOB_JSON = """json_build_object('id', j.id, 'story_id', j.story_id, 'system', j.system, 'target_id', j.target_id,
  'status', j.status, 'progress', j.progress, 'error', j.error, 'created_at', j.created_at,
  'finished_at', j.finished_at)"""


def queue_of(system: str) -> str:
    return BULK_QUEUE if system in BULK_SYSTEMS else FAST_QUEUE


async def enqueue_existing(arq_pool, job_id: str, system: str) -> None:
    await arq_pool.enqueue_job("run_job", job_id, _job_id=job_id, _queue_name=queue_of(system))


async def enqueue(pool: asyncpg.Pool, arq_pool, story_id: str, system: str, *, target_id: str | None = None,
                  params: dict | None = None, created_by: str | None = None) -> dict:
    try:
        row = await pool.fetchrow(f"""
          with j as (insert into generation_jobs (story_id, system, target_id, params, created_by)
                     values ($1, $2, $3, $4, $5) returning *)
          select {JOB_JSON} as job from j""", story_id, system, target_id, params or {}, created_by)
    except asyncpg.UniqueViolationError:
        running = await pool.fetchrow(f"""select {JOB_JSON} as job from generation_jobs j
          where j.story_id = $1 and j.status in ('queued', 'running')
            and (($2::uuid is null and j.system = any($3::job_system[])) or j.target_id = $2::uuid)
          order by j.created_at desc limit 1""", story_id, target_id, list(BULK_SYSTEMS))
        raise AppError("job_already_running", "这一步正在生成中", {"job": running["job"] if running else None})
    job = row["job"]
    try:
        await enqueue_existing(arq_pool, str(job["id"]), system)
    except Exception as e:  # Redis 不可用：任务留在 queued，reconcile_jobs 会补投
        log.warning("enqueue to redis failed: %s", e)
    return job


async def active_for_story(pool: asyncpg.Pool, story_id: str) -> list[dict]:
    rows = await pool.fetch(f"""select {JOB_JSON} as job from generation_jobs j
      where j.story_id = $1 and j.status in ('queued', 'running') order by j.created_at""", story_id)
    return [r["job"] for r in rows]


async def cancel(pool: asyncpg.Pool, job_id: str, owner_id: str) -> dict:
    """取消排队中或进行中的任务：worker 在每一步之间检查到 cancelled 就停下，已经生成好的内容保留。"""
    try:
        row = await pool.fetchrow(f"""
          with u as (update generation_jobs j set status = 'cancelled', finished_at = now()
                     from stories s where s.id = j.story_id and j.id = $1::uuid and s.owner_id = $2
                       and j.status in ('queued', 'running') returning j.*)
          select {JOB_JSON} as job from u j""", job_id, owner_id)
    except (asyncpg.DataError, ValueError):
        row = None
    if row is None:
        return await get(pool, job_id, owner_id)  # 已经结束了：返回当前状态
    return row["job"]


async def mine(pool: asyncpg.Pool, owner_id: str) -> list[dict]:
    """全站任务中心：这个用户进行中的任务，和最近 3 分钟内结束的任务（用来弹"已完成"提示）。"""
    rows = await pool.fetch(f"""
      select {JOB_JSON} as job, coalesce(s.title, left(s.idea, 16)) as title, j.started_at
      from generation_jobs j join stories s on s.id = j.story_id
      where s.owner_id = $1 and s.deleted_at is null
        and (j.status in ('queued', 'running') or j.finished_at > now() - interval '3 minutes')
      order by j.created_at desc limit 20""", owner_id)
    return [{**r["job"], "story_title": r["title"],
             "started_at": r["started_at"].isoformat() if r["started_at"] else None} for r in rows]


async def get(pool: asyncpg.Pool, job_id: str, owner_id: str) -> dict:
    try:
        row = await pool.fetchrow(f"""select {JOB_JSON} as job from generation_jobs j join stories s on s.id = j.story_id
          where j.id = $1::uuid and s.owner_id = $2""", job_id, owner_id)
    except (asyncpg.DataError, ValueError):
        row = None
    if row is None:
        raise AppError("not_found", "找不到这个任务")
    return row["job"]
