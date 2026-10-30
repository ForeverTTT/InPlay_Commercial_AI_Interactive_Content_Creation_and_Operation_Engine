"""权限隔离：每个用户只能看到、修改自己作品的后台；访客只能游玩。还有数据库约束（AC-M3-02/03/04）和埋点性能。"""
from __future__ import annotations

import asyncio
import json
import time
import uuid

import asyncpg
import pytest

from .conftest import TEST_DSN, new_client, register


def _sql(q: str, *args):
    async def run():
        c = await asyncpg.connect(TEST_DSN)
        try:
            return await c.fetch(q, *args)
        finally:
            await c.close()
    return asyncio.run(run())


def _published_story(owner_id: str, visibility: str = "public") -> tuple[str, str, dict]:
    """直接写库造一个已发布的小故事：起点 → 两个结局。"""
    sid, n0, n1, n2, e1, e2 = (str(uuid.uuid4()) for _ in range(6))
    graph = {"story": {"title": "隔离测试"}, "characters": [], "start_node": n0,
             "nodes": [{"id": n0, "title": "起", "narration": "x", "image_url": None, "pos": {"x": 0, "y": 0}},
                       {"id": n1, "title": "好", "narration": "x", "image_url": None, "is_ending": True, "ending_type": "good", "pos": {"x": 300, "y": 0}},
                       {"id": n2, "title": "坏", "narration": "x", "image_url": None, "is_ending": True, "ending_type": "bad", "pos": {"x": 300, "y": 150}}],
             "edges": [{"id": e1, "from": n0, "to": n1, "label": "走", "sort_order": 0},
                       {"id": e2, "from": n0, "to": n2, "label": "留", "sort_order": 1}]}
    _sql("""insert into stories (id, owner_id, idea, title, stage, visibility)
            values ($1, $2, '隔离测试的想法', '隔离测试', 'published', $3)""", sid, owner_id, visibility)
    vid = _sql("""insert into story_versions (story_id, version_no, graph_json, title, draft_revision, publish_checks, node_count, ending_count)
                  values ($1, 1, $2::jsonb, '隔离测试', 0, '{}'::jsonb, 3, 2) returning id""", sid, json.dumps(graph))[0]["id"]
    _sql("update stories set current_version_id = $2 where id = $1", sid, vid)
    return sid, str(vid), {"n0": n0, "n1": n1, "e1": e1}


def test_anonymous_can_only_play(app):
    anon = new_client(app)
    assert anon.post("/api/stories", json={"idea": "访客想要创作一个故事"}).status_code == 401
    assert anon.get("/api/me/stories").status_code == 401
    assert anon.get("/api/analytics/overview").status_code == 401
    assert anon.get("/api/community/stories").status_code == 200


def test_story_isolation(app):
    a, _ = register(app)
    b, _ = register(app)
    r = a.post("/api/stories", json={"idea": "用户 A 的私人故事，用来测试隔离"})
    assert r.status_code == 201
    sid, job = r.json()["story"]["id"], r.json()["job"]["id"]
    assert a.get(f"/api/stories/{sid}").status_code == 200
    for method, path, body in [("get", f"/api/stories/{sid}", None), ("get", f"/api/stories/{sid}/graph", None),
                               ("patch", f"/api/stories/{sid}", {"title": "偷改"}), ("delete", f"/api/stories/{sid}", None),
                               ("get", f"/api/jobs/{job}", None), ("get", f"/api/stories/{sid}/jobs/active", None),
                               ("post", f"/api/stories/{sid}/nodes", {"revision": 0, "title": "x"}),
                               ("post", f"/api/stories/{sid}/characters", {"name": "x", "role": "y"}),
                               ("get", f"/api/stories/{sid}/versions", None)]:
        r = getattr(b, method)(path, **({"json": body} if body else {}))
        assert r.status_code == 404, (method, path, r.status_code)
    assert not any(s["id"] == sid for s in b.get("/api/me/stories").json())
    assert any(s["id"] == sid for s in a.get("/api/me/stories").json())


def test_analytics_isolation_and_play(app):
    a, _ = register(app)
    owner = a.get("/api/me").json()["id"]
    sid, vid, ids = _published_story(owner)
    b, _ = register(app)
    for p in ("summary", "trend", "edges", "nodes", "map"):
        assert b.get(f"/api/analytics/stories/{sid}/{p}").status_code == 404
        assert a.get(f"/api/analytics/stories/{sid}/{p}").status_code == 200
    # 访客游玩，另一个用户冒充上报 → 403
    v = new_client(app)
    pl = v.get(f"/api/play/{sid}").json()
    assert pl["is_author"] is False and pl["version_id"] == vid
    assert a.get(f"/api/play/{sid}").json()["is_author"] is True
    sess = v.post("/api/play/sessions", json={"story_id": sid, "version_id": vid, "source": "link"}).json()["session_id"]
    ev = [{"event_id": str(uuid.uuid4()), "type": "node_enter", "node_id": ids["n0"], "seq": 1}]
    assert b.post(f"/api/play/sessions/{sess}/events", json={"events": ev}).status_code == 403
    assert v.post(f"/api/play/sessions/{sess}/events", json={"events": ev}).json()["accepted"] == 1


def test_delisted_and_unlisted(app):
    a, _ = register(app)
    owner = a.get("/api/me").json()["id"]
    sid, _, _ = _published_story(owner, "unlisted")
    anon = new_client(app)
    assert anon.get(f"/api/play/{sid}").status_code == 200  # 不公开：链接能玩
    assert not any(x["id"] == sid for x in anon.get("/api/community/stories").json()["items"])  # 但不在社区
    a.patch(f"/api/stories/{sid}", json={"visibility": "delisted"})
    assert anon.get(f"/api/play/{sid}").status_code == 404


def test_events_batch_under_100ms(app):
    """AC-M10-07：50 条事件一批写入 < 100ms（本机数据库；线上东京库单次往返就要约 270ms）。"""
    a, _ = register(app)
    sid, vid, ids = _published_story(a.get("/api/me").json()["id"])
    v = new_client(app)
    v.get(f"/api/play/{sid}")
    sess = v.post("/api/play/sessions", json={"story_id": sid, "version_id": vid, "source": "link"}).json()["session_id"]
    v.post(f"/api/play/sessions/{sess}/events", json={"events": [{"event_id": str(uuid.uuid4()), "type": "heartbeat", "node_id": ids["n0"], "seq": 1}]})
    evs = [{"event_id": str(uuid.uuid4()), "type": "node_enter" if i % 2 else "node_exit", "node_id": ids["n0"], "seq": i + 2,
            "dwell_ms": 100} for i in range(50)]
    t = time.perf_counter()
    r = v.post(f"/api/play/sessions/{sess}/events", json={"events": evs})
    ms = (time.perf_counter() - t) * 1000
    assert r.status_code == 200 and r.json()["accepted"] == 50
    assert ms < 100, f"{ms:.0f}ms"


def test_db_constraints():
    """AC-M3-02/03/04：角色锁定触发器、唯一索引、所有表开启 RLS 且没有策略。"""
    pid, sid = str(uuid.uuid4()), str(uuid.uuid4())
    _sql("insert into profiles (id, nickname) values ($1, 'c')", pid)
    _sql("insert into stories (id, owner_id, idea) values ($1, $2, 'constraint test idea')", sid, pid)
    cid = _sql("insert into characters (story_id, key, name, role) values ($1, 'a', 'A', 'r') returning id", sid)[0]["id"]
    _sql("update stories set characters_locked_at = now() where id = $1", sid)
    with pytest.raises(asyncpg.RaiseError):
        _sql("update characters set name = 'B' where id = $1", cid)
    n1 = _sql("insert into nodes (story_id, key, title, is_start) values ($1, 'n1', 'x', true) returning id", sid)[0]["id"]
    with pytest.raises(asyncpg.UniqueViolationError):
        _sql("insert into nodes (story_id, key, title, is_start) values ($1, 'n2', 'y', true)", sid)
    n2 = _sql("insert into nodes (story_id, key, title) values ($1, 'n3', 'z') returning id", sid)[0]["id"]
    _sql("insert into edges (story_id, key, from_node, to_node, label) values ($1, 'e1', $2, $3, 'go')", sid, n1, n2)
    with pytest.raises(asyncpg.UniqueViolationError):
        _sql("insert into edges (story_id, key, from_node, to_node, label) values ($1, 'e2', $2, $3, 'go')", sid, n1, n2)
    with pytest.raises(asyncpg.CheckViolationError):
        _sql("insert into edges (story_id, key, from_node, to_node, label) values ($1, 'e3', $2, $2, 'loop')", sid, n1)
    no_rls = _sql("""select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
                     where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity and c.relname <> 'schema_migrations'""")
    assert not no_rls, [r["relname"] for r in no_rls]
    assert not _sql("select 1 from pg_policies where schemaname = 'public'")
