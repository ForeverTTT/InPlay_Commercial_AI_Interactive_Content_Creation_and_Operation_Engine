"""JobRunner：任务生命周期、心跳、锁、错误处理（工程架构设计 9.2）。

1. status 不是 queued（已被取消或已执行过）就直接返回 —— arq 重投时保证幂等
2. status → running，started_at，attempts+1
3. 取 Redis 锁（整体任务锁故事，单体任务锁节点 / 角色）；拿不到 → 改回 queued，10 秒后重新排队
4. 心跳协程：每 30 秒更新 heartbeat_at、续期锁
5. 构造 EngineDeps，运行对应的图
6. 成功：done + 成本；失败：failed + error 事件；最后发 done 事件、释放锁、事件流 EXPIRE 3600
"""
from __future__ import annotations

import asyncio
import logging
import uuid

from inplay_engine.contracts import BULK_SYSTEMS, JobDone, JobError
from inplay_engine.deps import EngineDeps
from inplay_engine.llm import LLMRouter, StructuredCaller
from inplay_engine.llm.embed import Embedder
from inplay_engine.orchestrator.runs import RUNS
from inplay_engine.ports import JobCancelled
from inplay_engine.errors import QUOTA_MESSAGE, QuotaExceeded
from inplay_engine.systems.common import RejectedIdea
from inplay_engine.tools.image import make_image_client
from inplay_engine.tools.moderation import make_moderator
from inplay_engine.tools.prompts import PromptLibrary

from ..adapters.pg_asset_store import PgAssetStore
from ..adapters.redis_event_sink import RedisEventSink, events_key
from ..adapters.sql_story_store import SqlStoryStore
from ..core.config import get_settings
from ..services import knowledge as kb_svc

log = logging.getLogger("inplay.worker")

TIMEOUTS = {"bulk": 12 * 60, "fast": 170}


async def _run_report(deps, params):
    """培训报告的 AI 文字（ToB 技术设计 9.3）：统计在 API 里算，只把白名单字段交给模型。"""
    from ..services import report as report_svc

    await report_svc.run_job(deps, params)


# 不在引擎里的任务（需要读统计数据）
API_RUNS = {"report": _run_report}
LOCK_TTL_MS = {"bulk": 10 * 60 * 1000, "fast": 3 * 60 * 1000}


def _lock_key(prefix: str, job) -> str:
    if job["system"] in BULK_SYSTEMS:
        return f"{prefix}:lock:story:{job['story_id']}:gen"
    return f"{prefix}:lock:target:{job['target_id']}"


async def run_job(pool, redis, arq, job_id: str) -> None:
    settings = get_settings()
    prefix = settings.redis_prefix
    job = await pool.fetchrow("""update generation_jobs set status = 'running', started_at = now(), heartbeat_at = now(),
                                 attempts = attempts + 1 where id = $1 and status = 'queued' returning *""", job_id)
    if job is None:
        return
    kind = "bulk" if job["system"] in BULK_SYSTEMS else "fast"
    lock = _lock_key(prefix, job)
    token = uuid.uuid4().hex
    if not await redis.set(lock, token, nx=True, px=LOCK_TTL_MS[kind]):
        await pool.execute("update generation_jobs set status = 'queued', attempts = attempts - 1 where id = $1", job_id)
        await arq.enqueue_job("run_job", job_id, _job_id=f"{job_id}:retry:{uuid.uuid4().hex[:6]}",
                              _queue_name=f"arq:{kind}", _defer_by=10)
        return

    sid = str(job["story_id"])
    store = SqlStoryStore(pool)
    generation = await store.load_settings(sid)
    # 角色 / 文字版 / 故事线 / 画面各自记住作者选的接口；没选过就用服务器默认
    step = {
        "intent_characters": "characters", "complete_character": "characters", "treatment": "treatment",
        "storyline": "storyline", "fill_node": "storyline",
        "visual": "visual", "render_node": "visual", "avatar": "visual",
    }.get(job["system"])
    llm_settings = settings.llm_for(generation.providers.get(step) if step else None)
    events = RedisEventSink(redis, prefix, job_id)
    router = LLMRouter(llm_settings)
    caller = StructuredCaller(router, record=store.record_call, job_id=job_id, story_id=sid)
    loaded = await store.load_brief(sid)
    palette = loaded[1].art_style.palette if loaded else None
    deps = EngineDeps(
        store=store, assets=PgAssetStore(pool), events=events, llm=caller,
        images=make_image_client(llm_settings, router.headers, palette),
        moderation=make_moderator(llm_settings.moderation_provider, caller), prompts=PromptLibrary(),
        flags=settings.flags, settings=llm_settings, job_id=job_id, story_id=sid,
        image_sem=asyncio.Semaphore(llm_settings.image_concurrency), generation=generation,
    )
    # 知识库模式：这个故事引入了知识库时，读出选中的知识点和来源段落（ToB 技术设计 5.1）；没有就是普通故事
    if job["system"] in ("intent_characters", "storyline", "fill_node", "treatment"):
        deps.knowledge = await kb_svc.load_story_knowledge(pool, sid)
        if deps.knowledge:
            deps.embedder = Embedder(llm_settings, record=store.record_call, job_id=job_id, story_id=sid)

    async def heartbeat():
        while True:
            await asyncio.sleep(30)
            try:
                await pool.execute("update generation_jobs set heartbeat_at = now() where id = $1", job_id)
                if await redis.get(lock) == token.encode():
                    await redis.pexpire(lock, LOCK_TTL_MS[kind])
            except Exception:
                log.exception("heartbeat failed")

    hb = asyncio.create_task(heartbeat())
    status, error = "done", None
    try:
        run = API_RUNS.get(job["system"]) or RUNS[job["system"]]
        await asyncio.wait_for(run(deps, dict(job["params"] or {})), TIMEOUTS[kind])
    except JobCancelled:
        status = "cancelled"
    except QuotaExceeded:
        status, error = "failed", QUOTA_MESSAGE
        await events.emit(deps.event(JobError, code="quota_exceeded", message=error))
    except RejectedIdea as e:
        status, error = "failed", f"这个想法不适合创作：{e}"
        await events.emit(deps.event(JobError, code="idea_rejected", message=error))
    except TimeoutError:
        status, error = "failed", "生成时间太长，已停止。请再试一次"
        await events.emit(deps.event(JobError, code="timeout", message=error))
    except Exception as e:
        log.exception("job %s failed", job_id)
        status, error = "failed", f"生成没有成功：{type(e).__name__}: {str(e)[:300]}"
        await events.emit(deps.event(JobError, code="job_failed", message=error))
    finally:
        hb.cancel()
    cost = await pool.fetchval("select coalesce(sum(cost_cents), 0) from llm_calls where job_id = $1", job_id)
    await pool.execute("""update generation_jobs set status = case when status = 'cancelled' then status else $2::job_status end,
                          error = $3, finished_at = now(), cost_cents = $4 where id = $1""", job_id, status, error, cost)
    await events.emit(deps.event(JobDone, status=status))
    try:
        if await redis.get(lock) == token.encode():
            await redis.delete(lock)
        await redis.expire(events_key(prefix, job_id), 3600)
    except Exception:
        log.exception("cleanup failed")
    log.info("job %s %s %s (%.2f 元)", job["system"], job_id, status, cost / 100)
