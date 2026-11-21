"""FastAPI 应用（工程架构设计第 8 节）。启动：uv run uvicorn app.main:create_app --factory --port 8000"""
from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

from arq import create_pool as create_arq_pool
from arq.connections import RedisSettings
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from redis.asyncio import Redis

from .core import errors, watchdog
from .core.config import get_settings
from .core.logging import setup_logging
from .db.session import RetryingPool, create_pool, keep_warm
from .routes import auth, creation, knowledge, public

log = logging.getLogger("inplay.api")

# 会改数据的请求必须来自本站页面（防 CSRF）；没有 Origin 的请求（脚本、curl）放行，cookie 是 SameSite=Lax
_SAFE = {"GET", "HEAD", "OPTIONS"}


async def _open_pool(settings):
    """连接数据库：网络抖动时最多等约 1 分钟；session pooler 满了（EMAXCONNSESSION）退回 transaction pooler。"""
    dsn = settings.db_dsn
    last: Exception | None = None
    for attempt in range(4):
        try:
            return RetryingPool(await create_pool(dsn, min_size=settings.db_pool_size, max_size=settings.db_pool_size))
        except Exception as e:
            last = e
            if "EMAXCONNSESSION" in str(e) and settings.database_url and dsn != settings.database_url:
                log.warning("session pooler 已满（每个项目最多 15 个客户端，可能有残留连接），改用 transaction pooler；每条查询会慢一些")
                dsn = settings.database_url
                continue
            log.warning("连不上数据库（%s），%d 秒后重试；如果一直失败，运行 pnpm check-env --online 检查网络",
                        type(e).__name__, 5 * (attempt + 1))
            await asyncio.sleep(5 * (attempt + 1))
    raise RuntimeError(f"连不上数据库：{type(last).__name__}") from last


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    app.state.settings = settings
    app.state.pool = await _open_pool(settings)
    warm = asyncio.create_task(keep_warm(app.state.pool, settings.db_pool_size))  # 连接保持活跃
    app.state.redis = Redis.from_url(settings.redis_url)
    app.state.arq = await create_arq_pool(RedisSettings.from_dsn(settings.redis_url))
    llm = settings.llm
    log.info("api ready (LLM=%s via %s, image=%s)", llm.provider, llm.backend, llm.image_provider)
    try:
        yield
    finally:
        warm.cancel()
        await app.state.arq.aclose()
        await app.state.redis.aclose()
        await app.state.pool.close()


def create_app() -> FastAPI:
    setup_logging()
    watchdog.start()
    app = FastAPI(title="InPlay API", version="0.1.0", lifespan=lifespan, docs_url="/api/docs",
                  openapi_url="/api/openapi.json")
    errors.install(app)

    allowed = {get_settings().public_origin.rstrip("/"), "http://localhost:3000", "http://127.0.0.1:3000"}

    @app.middleware("http")
    async def same_origin(request: Request, call_next):
        origin = request.headers.get("origin")
        if request.method not in _SAFE and origin and origin.rstrip("/") not in allowed:
            return JSONResponse({"error": {"code": "forbidden", "message": "请求来源不被允许", "details": {}}},
                                status_code=403)
        return await call_next(request)

    app.include_router(auth.router)
    app.include_router(creation.router)
    app.include_router(public.router)
    app.include_router(knowledge.router)
    return app
