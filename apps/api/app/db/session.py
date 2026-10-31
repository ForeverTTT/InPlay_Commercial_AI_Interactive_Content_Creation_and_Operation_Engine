"""数据库连接池（工程架构设计 7.2）。

- 建立一次连接要 2–5 秒，所以连接放在池里长期复用，启动时预热；连接超时 30 秒，失败重试一次。
- 用 session pooler（5432）+ 语句缓存：每个查询约 270ms；所以 repo 尽量一个请求一两条 SQL。
"""
from __future__ import annotations

import asyncio
import json
import logging
import re

import asyncpg

log = logging.getLogger("inplay.db")


async def _init(conn: asyncpg.Connection) -> None:
    await conn.set_type_codec("jsonb", encoder=json.dumps, decoder=json.loads, schema="pg_catalog")
    await conn.set_type_codec("json", encoder=json.dumps, decoder=json.loads, schema="pg_catalog")


async def create_pool(dsn: str, *, min_size: int = 2, max_size: int = 5, transaction_pooler: bool = False) -> asyncpg.Pool:
    kwargs = dict(min_size=min_size, max_size=max_size, init=_init, timeout=30, command_timeout=60,
                  max_inactive_connection_lifetime=240)
    if transaction_pooler or ":6543/" in dsn:
        kwargs["statement_cache_size"] = 0
    for attempt in range(2):
        try:
            return await asyncpg.create_pool(dsn, **kwargs)
        except (TimeoutError, OSError, asyncpg.PostgresError) as e:
            if attempt:
                raise
            log.warning("db connect failed (%s), retrying", e)
            await asyncio.sleep(2)
    raise RuntimeError("unreachable")


async def keep_warm(pool, size: int, every: float = 60.0) -> None:
    """每 every 秒在 size 个连接上各跑一次 select 1，让连接一直保持活跃。

    连接空闲超过 240 秒会被回收（防止用到被 pooler 断开的连接）；下一个生成任务开始时就得重新连接，
    而到 Supabase 东京 pooler 新建连接有时要 20 秒以上。保持活跃后任务开始时不用再等。
    """
    while True:
        await asyncio.sleep(every)

        async def ping():
            async with pool.acquire() as c:
                await c.fetchval("select 1")
                await asyncio.sleep(0.05)  # 稍微占住，让几次 ping 落在不同的连接上
        try:
            await asyncio.gather(*(ping() for _ in range(size)), return_exceptions=True)
        except Exception:  # noqa: BLE001  保活失败不影响任何业务
            log.debug("keep_warm failed", exc_info=True)


_CONN_ERRORS = (asyncpg.ConnectionDoesNotExistError, asyncpg.InterfaceError, ConnectionError, OSError)
_WRITE = re.compile(r"\b(insert|update|delete|merge|alter|create|drop|truncate|grant|nextval|pg_advisory_\w+)\b", re.IGNORECASE)


def is_read_only(sql: str) -> bool:
    return not _WRITE.search(sql)


class RetryingPool:
    """单条只读语句遇到"连接被断开"时换一个连接重试（最多两次）：本机到东京的网络偶尔抖动、连接池回收连接。

    写语句不重试——第一次可能已经提交，重试会重复写；写失败就按原样报错，由任务对账（reconcile_jobs）或用户重试处理。
    acquire() / transaction 原样透传。API 和 worker 都用它。
    """

    def __init__(self, pool: asyncpg.Pool):
        self._pool = pool

    def __getattr__(self, name):
        return getattr(self._pool, name)

    async def _call(self, method: str, sql: str, *args, **kwargs):
        tries = 3 if is_read_only(sql) else 1
        for i in range(tries):
            try:
                return await getattr(self._pool, method)(sql, *args, **kwargs)
            except _CONN_ERRORS as e:
                if i == tries - 1:
                    raise
                log.warning("db %s: connection lost (%s), retrying read", method, type(e).__name__)
                await asyncio.sleep(0.5 * (i + 1))
        raise RuntimeError("unreachable")

    async def execute(self, sql, *a, **k):
        return await self._call("execute", sql, *a, **k)

    async def fetch(self, sql, *a, **k):
        return await self._call("fetch", sql, *a, **k)

    async def fetchrow(self, sql, *a, **k):
        return await self._call("fetchrow", sql, *a, **k)

    async def fetchval(self, sql, *a, **k):
        return await self._call("fetchval", sql, *a, **k)
