"""API 集成测试：连本机临时 Postgres 17（infra/docker-compose.dev.yml 的 testdb），不碰线上 Supabase。

运行：pnpm test:api（会自动启动 testdb、执行迁移、跑这些测试）。testdb 没启动时整组测试跳过。
测试用 fake 模型、console 邮件；Redis 用本机容器的第 15 号库，key 前缀是 test。
"""
from __future__ import annotations

import os
import re
import socket
import uuid
from pathlib import Path

import pytest
from dotenv import dotenv_values

ROOT = Path(__file__).resolve().parents[3]
TEST_DSN = os.environ.get("TEST_DATABASE_URL", "postgresql://postgres:inplay@127.0.0.1:55432/inplay_test")


def _reachable(host: str, port: int) -> bool:
    try:
        socket.create_connection((host, port), timeout=1).close()
        return True
    except OSError:
        return False


if not _reachable("127.0.0.1", 55432):
    pytest.skip("testdb 没有启动：运行 pnpm test:api", allow_module_level=True)

_env = dotenv_values(ROOT / ".env")
os.environ.update({
    "DATABASE_URL": TEST_DSN, "DATABASE_URL_DIRECT": TEST_DSN, "APP_ENV": "test", "EMAIL_PROVIDER": "console",
    "LLM_PROVIDER": "fake", "IMAGE_PROVIDER": "fake", "MODERATION_PROVIDER": "fake",
    "REDIS_URL": re.sub(r"/\d+$", "/15", _env.get("REDIS_URL", "redis://localhost:6379/0")),
})

from app.main import create_app
from fastapi.testclient import TestClient

_tc: TestClient | None = None


@pytest.fixture(scope="session")
def app():
    """整个测试会话只启动一次应用（一个事件循环、一个连接池）；不同的"用户"用各自的 cookie。"""
    global _tc
    # 清空测试用的 Redis 库（第 15 号）：限流计数不跨测试运行累积
    import redis as redis_sync

    redis_sync.Redis.from_url(os.environ["REDIS_URL"]).flushdb()
    application = create_app()
    _tc = TestClient(application)
    _tc.__enter__()
    yield application
    _tc.__exit__(None, None, None)


class Session:
    """一个独立的浏览器：自己的 cookie（登录会话 / 访客 cookie），共用同一个测试客户端。"""

    def __init__(self):
        self.jar: dict[str, str] = {}

    @property
    def cookies(self):
        return self.jar

    def _req(self, method: str, url: str, **kw):
        assert _tc is not None
        _tc.cookies.clear()
        for k, v in self.jar.items():
            _tc.cookies.set(k, v)
        r = getattr(_tc, method)(url, **kw)
        self.jar = dict(_tc.cookies.items())
        return r

    def get(self, url, **kw):
        return self._req("get", url, **kw)

    def post(self, url, **kw):
        return self._req("post", url, **kw)

    def patch(self, url, **kw):
        return self._req("patch", url, **kw)

    def put(self, url, **kw):
        return self._req("put", url, **kw)

    def delete(self, url, **kw):
        return self._req("delete", url, **kw)


def new_client(app) -> Session:
    return Session()


def register(app, name: str | None = None, password: str = "test1234") -> tuple[Session, dict]:
    """注册一个一次性账号并返回已登录的客户端。"""
    c = new_client(app)
    name = name or f"t_{uuid.uuid4().hex[:10]}"
    email = f"{name}@example.com"
    r = c.post("/api/auth/email-code", json={"email": email, "purpose": "register"})
    assert r.status_code == 200, r.text
    r = c.post("/api/auth/register", json={"username": name, "email": email, "code": r.json()["dev_code"], "password": password})
    assert r.status_code == 200, r.text
    return c, {"username": name, "email": email, "password": password}
