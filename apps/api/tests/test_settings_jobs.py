"""生成参数、文字版故事、任务取消、全站任务中心、运行模式。"""
from __future__ import annotations

from .conftest import new_client, register
from .test_isolation import _sql


def test_create_with_settings_and_update(app):
    a, _ = register(app)
    r = a.post("/api/stories", json={"idea": "一个新柜员第一次独自面对可疑的大额转账",
                                      "settings": {"acts": 2, "scenes": [8, 10], "endings": [2, 3], "characters": [1, 9]}})
    assert r.status_code == 201
    sid = r.json()["story"]["id"]
    d = a.get(f"/api/stories/{sid}").json()
    # 超出硬上限的值被收进范围；没给的项是默认值
    assert d["settings"]["acts"] == 2 and d["settings"]["characters"] == [2, 6] and d["settings"]["depth"] == [4, 7]
    assert d["treatment"] is None
    r = a.put(f"/api/stories/{sid}/settings", json={"settings": {"acts": 4, "dialogue": "long"}})
    assert r.status_code == 200 and r.json()["settings"]["acts"] == 4 and r.json()["settings"]["dialogue"] == "long"
    # 别人改不了
    b, _ = register(app)
    assert b.put(f"/api/stories/{sid}/settings", json={"settings": {"acts": 3}}).status_code == 404


def test_treatment_edit_and_regenerate_rules(app):
    a, _ = register(app)
    sid = a.post("/api/stories", json={"idea": "一个新柜员第一次独自面对可疑的大额转账"}).json()["story"]["id"]
    # 角色还没生成：不能重写文字版故事
    assert a.post(f"/api/stories/{sid}/treatment/regenerate").status_code >= 400
    text = "开端：新柜员林夏第一次独自上柜。" * 3
    r = a.put(f"/api/stories/{sid}/treatment", json={"text": text})
    assert r.status_code == 200 and r.json()["treatment"]["source"] == "user" and r.json()["treatment"]["text"] == text
    assert a.put(f"/api/stories/{sid}/treatment", json={"text": "太短"}).status_code == 422
    # 角色生成好之后可以重写（快速队列，目标是故事本身）
    _sql("update generation_jobs set status = 'done' where story_id = $1::uuid", sid)
    _sql("update stories set stage = 'characters' where id = $1::uuid", sid)
    r = a.post(f"/api/stories/{sid}/treatment/regenerate")
    assert r.status_code == 200 and r.json()["job"]["system"] == "treatment"


def test_cancel_and_my_jobs(app):
    a, _ = register(app)
    created = a.post("/api/stories", json={"idea": "一个新柜员第一次独自面对可疑的大额转账"}).json()
    jid = created["job"]["id"]
    mine = a.get("/api/me/jobs").json()
    assert any(j["id"] == jid and j["status"] in ("queued", "running") and j["story_title"] for j in mine)
    b, _ = register(app)
    assert b.post(f"/api/jobs/{jid}/cancel").status_code == 404  # 不能取消别人的任务
    assert not any(j["id"] == jid for j in b.get("/api/me/jobs").json())
    r = a.post(f"/api/jobs/{jid}/cancel")
    assert r.status_code == 200 and r.json()["status"] == "cancelled"
    assert a.post(f"/api/jobs/{jid}/cancel").json()["status"] == "cancelled"  # 再取消一次：幂等


def test_meta_reports_mode(app):
    r = new_client(app).get("/api/meta").json()
    assert set(r) >= {"llm", "image", "real"}


def test_reconcile_only_resumes_recently_interrupted_jobs(app):
    """启动时只补跑最近中断的任务；中断太久的直接失败，不会用真实模型重跑。"""
    import asyncio

    import asyncpg

    from app.workers.cron import EXPIRED_ERROR, reconcile_jobs

    from .conftest import TEST_DSN

    a, _ = register(app)
    ids = [a.post("/api/stories", json={"idea": "一个新柜员第一次独自面对可疑的大额转账"}).json()["job"]["id"]
           for _ in range(3)]
    recent, old_running, old_queued = ids
    _sql("""update generation_jobs set status = 'running', attempts = 1, started_at = now() - interval '6 minutes',
              heartbeat_at = now() - interval '5 minutes' where id = $1::uuid""", recent)
    _sql("""update generation_jobs set status = 'running', attempts = 1, started_at = now() - interval '2 days',
              heartbeat_at = now() - interval '2 days' where id = $1::uuid""", old_running)
    _sql("""update generation_jobs set status = 'queued', created_at = now() - interval '2 days',
              updated_at = now() - interval '2 days' where id = $1::uuid""", old_queued)

    enqueued: list[str] = []

    class Arq:
        async def enqueue_job(self, fn, job_id, **kw):
            enqueued.append(job_id)

    async def run():
        pool = await asyncpg.create_pool(TEST_DSN, min_size=1, max_size=2)
        try:
            await reconcile_jobs({"pool": pool, "arq": Arq()})
        finally:
            await pool.close()
    asyncio.run(run())

    rows = {str(r["id"]): r for r in _sql("select id, status, error from generation_jobs where id = any($1::uuid[])", ids)}
    assert rows[recent]["status"] == "queued" and recent in enqueued
    for jid in (old_running, old_queued):
        assert rows[jid]["status"] == "failed" and rows[jid]["error"] == EXPIRED_ERROR and jid not in enqueued
