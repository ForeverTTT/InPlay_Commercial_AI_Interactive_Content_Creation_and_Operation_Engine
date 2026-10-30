"""Redis Stream → SSE（工程架构设计 8.5）。

- 有 Last-Event-ID 时从它之后开始 XREAD；没有时从 0 开始（事件流最多保留 500 条）。
- 每 15 秒发一条注释行 ": ping"；读到 done 后发出并关闭；任务已结束且事件流已过期：直接发 done 然后关闭。
- 连接 30 分钟后服务端主动关闭，前端自动重连。
"""
from __future__ import annotations

import asyncio
import json
import time

from fastapi.responses import StreamingResponse

from .adapters.redis_event_sink import decode_entry, events_key

PING_EVERY = 15
MAX_SECONDS = 1800


def _frame(entry_id: str, etype: str, data: str) -> str:
    return f"id: {entry_id}\nevent: {etype}\ndata: {data}\n\n"


async def job_stream(redis, prefix: str, pool, job_id: str, last_id: str | None) -> StreamingResponse:
    key = events_key(prefix, job_id)

    async def gen():
        cursor = last_id or "0"
        started = time.monotonic()
        last_ping = time.monotonic()
        yield ": connected\n\n"
        while time.monotonic() - started < MAX_SECONDS:
            try:
                res = await redis.xread({key: cursor}, block=5000, count=100)
            except Exception:
                await asyncio.sleep(1)
                continue
            if res:
                for _, entries in res:
                    for entry_id, fields in entries:
                        eid = entry_id.decode() if isinstance(entry_id, bytes) else entry_id
                        etype, data = decode_entry(fields)
                        cursor = eid
                        yield _frame(eid, etype, data)
                        if etype == "done":
                            return
            else:
                status = await pool.fetchval("select status from generation_jobs where id = $1", job_id)
                if status in ("done", "failed", "cancelled") and not await redis.exists(key):
                    yield _frame("0-0", "done", json.dumps({"type": "done", "job_id": job_id, "status": status}))
                    return
            if time.monotonic() - last_ping >= PING_EVERY:
                last_ping = time.monotonic()
                yield ": ping\n\n"

    return StreamingResponse(gen(), media_type="text/event-stream", headers={
        "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no", "Connection": "keep-alive"})
