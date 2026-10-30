"""ports.EventSink 的 Redis Stream 实现（数据库设计 16.1）。调用方保证先写库，再发事件。"""
from __future__ import annotations

import json

from redis.asyncio import Redis


def events_key(prefix: str, job_id: str) -> str:
    return f"{prefix}:job:{job_id}:events"


class RedisEventSink:
    def __init__(self, redis: Redis, prefix: str, job_id: str):
        self.redis = redis
        self.key = events_key(prefix, job_id)

    async def emit(self, event) -> None:
        data = event.model_dump_json()
        await self.redis.xadd(self.key, {"type": event.type, "data": data}, maxlen=500, approximate=True)


def decode_entry(fields: dict) -> tuple[str, str]:
    t = fields.get(b"type") or fields.get("type")
    d = fields.get(b"data") or fields.get("data")
    return (t.decode() if isinstance(t, bytes) else t), (d.decode() if isinstance(d, bytes) else d)


__all__ = ["RedisEventSink", "decode_entry", "events_key", "json"]
