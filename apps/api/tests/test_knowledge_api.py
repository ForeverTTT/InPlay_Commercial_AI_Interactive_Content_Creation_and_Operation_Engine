"""ToB 知识库与培训报告（ToB 技术设计第 13 节 API 部分）。"""
from __future__ import annotations

import asyncio
import base64
import json
import re
import uuid

from app.core.config import get_settings
from app.db.session import create_pool
from app.services import knowledge as kb_svc
from app.services import report as report_svc

from .conftest import ROOT, TEST_DSN, new_client, register
from .test_isolation import _sql

DEMO = ROOT / "doc" / "11.21更新 私有知识库" / "demo_知识库_商业行为准则.txt"


def _index(kb_id: str) -> None:
    async def run():
        pool = await create_pool(TEST_DSN, min_size=1, max_size=2)
        try:
            await kb_svc.run_index(pool, kb_id, get_settings().llm)
        finally:
            await pool.close()
    asyncio.run(run())


def _kb_with_demo(c) -> tuple[str, dict]:
    kb = c.post("/api/kb", json={"name": "示例银行行为准则", "domain": "金融合规"}).json()
    data = base64.b64encode(DEMO.read_bytes()).decode()
    r = c.post(f"/api/kb/{kb['id']}/documents", json={"filename": DEMO.name, "data": data})
    assert r.status_code == 201, r.text
    assert r.json()["kb"]["status"] == "indexing"
    _index(kb["id"])
    return kb["id"], c.get(f"/api/kb/{kb['id']}/outline").json()


def test_kb_owner_isolation_index_and_dedupe(app):
    a, _ = register(app)
    kid, outline = _kb_with_demo(a)
    assert outline["kb"]["status"] == "ready" and outline["kb"]["points"] > 5
    names = [c["name"] for c in outline["categories"]]
    assert "礼品与招待" in names and "供应商付款控制" in names
    p = outline["categories"][0]["points"][0]
    assert p["sources"] and p["sources"][0]["lines"][0] >= 1
    # 同一份内容不重复处理
    data = base64.b64encode(DEMO.read_bytes()).decode()
    assert a.post(f"/api/kb/{kid}/documents", json={"filename": "again.txt", "data": data}).json()["duplicate"] is True
    _index(kid)
    assert a.get(f"/api/kb/{kid}").json()["points"] == outline["kb"]["points"]
    # 段落原文只有作者能看
    cid = p["sources"][0]["chunk_id"]
    assert a.get(f"/api/kb/chunks/{cid}").json()["text"]
    b, _ = register(app)
    assert b.get(f"/api/kb/{kid}").status_code == 404
    assert b.get(f"/api/kb/{kid}/outline").status_code == 404
    assert b.get(f"/api/kb/chunks/{cid}").status_code == 404
    assert b.patch(f"/api/kb/points/{p['id']}", json={"title": "x"}).status_code == 404
    assert b.get("/api/kb").json() == []
    # 作者改过的知识点：标记 edited，重新处理不覆盖
    r = a.patch(f"/api/kb/points/{p['id']}", json={"title": "改过的标题", "must_rule": ""})
    assert r.json()["title"] == "改过的标题" and r.json()["must_rule"] is None


def test_story_knowledge_many_to_many_and_delete_guard(app):
    a, _ = register(app)
    kid, outline = _kb_with_demo(a)
    pids = [p["id"] for c in outline["categories"] for p in c["points"]][:3]
    r = a.post("/api/stories", json={"idea": "银行新员工在年底遇到供应商送礼和账户变更的两难，需要做出合规的选择",
                                     "knowledge": {"items": [{"kb_id": kid, "point_ids": pids}]}})
    assert r.status_code == 201, r.text
    sid = r.json()["story"]["id"]
    got = a.get(f"/api/stories/{sid}/knowledge").json()["items"]
    assert got[0]["kb_id"] == kid and sorted(got[0]["point_ids"]) == sorted(pids) and len(got[0]["points"]) == 3
    # 别人的知识库不能引入
    b, _ = register(app)
    other = b.post("/api/kb", json={"name": "别人的"}).json()
    assert a.put(f"/api/stories/{sid}/knowledge", json={"items": [{"kb_id": other["id"]}]}).status_code == 422
    # 空 point_ids = 全部知识点
    got = a.put(f"/api/stories/{sid}/knowledge", json={"items": [{"kb_id": kid, "point_ids": []}]}).json()["items"]
    assert len(got[0]["point_ids"]) == outline["kb"]["points"]
    assert a.get("/api/kb").json()[0]["used_by"] == 1
    # 被草稿引用：删除返回 409 + 故事列表；确认后才删
    r = a.delete(f"/api/kb/{kid}")
    assert r.status_code == 409 and r.json()["error"]["details"]["stories"][0]["story_id"] == sid
    assert a.delete(f"/api/kb/{kid}?force=true").status_code == 204
    assert a.get(f"/api/stories/{sid}/knowledge").json()["items"] == []


def _kb_story(owner_id: str, kid: str) -> tuple[str, str, dict]:
    """直接写库造一个带知识库判定的已发布故事：起点 →（合规）好结局 / （违规）出局；第二个节点是填写题。"""
    chunk = _sql("""select c.id, c.text, c.char_start from kb_chunks c join kb_sections s on s.id = c.section_id
                    join kb_documents d on d.id = s.doc_id where d.kb_id = $1 order by c.char_start limit 1""", kid)[0]
    p = _sql("select id, title from kb_points where kb_id = $1 order by created_at limit 1", kid)[0]
    sid, n0, n1, g1, ok, e1, e2, e3, e4 = (str(uuid.uuid4()) for _ in range(9))
    _sql("""insert into stories (id, owner_id, idea, title, stage, visibility) values ($1, $2, '知识库测试的想法', '知识库测试',
            'storyline', 'public')""", sid, owner_id)
    _sql("insert into story_kbs (story_id, kb_id, point_ids) values ($1, $2, $3::uuid[])", sid, kid, [p["id"]])
    quote = chunk["text"][:12]
    cite = json.dumps({"chunk_id": str(chunk["id"]), "quote": quote, "span": [chunk["char_start"], chunk["char_start"] + 12]})
    rule = json.dumps({"kind": "input", "prompt": "写下你会怎么做",
                       "answer_rule": {"match": "keywords", "must_include": [["申报", "登记"], ["婉拒", "退回"]],
                                       "must_not": [], "exact": None}, "locked_by_author": False})
    _sql(f"""insert into nodes (id, story_id, key, title, is_start, point_ids, citations, content_status, narration)
             values ($1, $2, 'n1', '晚宴之后', true, $3::uuid[], '[{cite}]'::jsonb, 'ready', 'x')""", n0, sid, [p["id"]])
    _sql("""insert into nodes (id, story_id, key, title, interaction, point_ids, content_status, narration)
            values ($1, $2, 'n2', '回复供应商', $3::jsonb, $4::uuid[], 'ready', 'x')""", n1, sid, rule, [p["id"]])
    _sql(f"""insert into nodes (id, story_id, key, title, is_ending, ending_type, is_gameover, ending_reason, ending_citation,
                                content_status, narration)
             values ($1, $2, 'g1', '出局', true, 'bad', true, '违反了礼品规定', '{cite}'::jsonb, 'ready', 'x')""", g1, sid)
    _sql("""insert into nodes (id, story_id, key, title, is_ending, ending_type, content_status, narration)
            values ($1, $2, 'e1', '好结局', true, 'good', 'ready', 'x')""", ok, sid)
    va = json.dumps({"verdict": "violation", "point_id": str(p["id"]), "rationale": "违反规定", "chunk_id": str(chunk["id"])})
    ca = json.dumps({"verdict": "compliant", "point_id": str(p["id"]), "rationale": "合规", "chunk_id": str(chunk["id"])})
    _sql("insert into edges (id, story_id, key, from_node, to_node, label, assessment) values ($1, $2, 'x1', $3, $4, '先收下', $5::jsonb)",
         e1, sid, n0, g1, va)
    _sql("insert into edges (id, story_id, key, from_node, to_node, label, assessment) values ($1, $2, 'x2', $3, $4, '婉拒', $5::jsonb)",
         e2, sid, n0, n1, ca)
    _sql("insert into edges (id, story_id, key, from_node, to_node, label, condition) values ($1, $2, 'x3', $3, $4, '按规定申报', 'pass')",
         e3, sid, n1, ok)
    _sql("insert into edges (id, story_id, key, from_node, to_node, label, condition) values ($1, $2, 'x4', $3, $4, '含糊带过', 'fail')",
         e4, sid, n1, g1)
    return sid, quote, {"n0": n0, "n1": n1, "g1": g1, "ok": ok, "e1": e1, "e2": e2, "e3": e3, "e4": e4,
                        "chunk": str(chunk["id"]), "point": str(p["id"])}


async def _snapshot(sid: str):
    from app.services.publish import knowledge_snapshot
    from app.db.repos import graph as repo
    pool = await create_pool(TEST_DSN, min_size=1, max_size=2)
    try:
        graph = await repo.load(pool, sid)
        return await knowledge_snapshot(pool, graph, sid)
    finally:
        await pool.close()


def test_publish_snapshot_meta_whitelist_and_report(app):
    a, _ = register(app)
    owner = a.get("/api/me").json()["id"]
    kid, _ = _kb_with_demo(a)
    sid, quote, ids = _kb_story(owner, kid)
    knowledge, nodes, edges = asyncio.run(_snapshot(sid))
    assert knowledge["domain"] == "金融合规" and list(knowledge["points"]) == ["p1"]
    # 编号和知识库页一致：第几个分类 · 分类里第几个知识点
    outline = a.get(f"/api/kb/{kid}/outline").json()["categories"]
    expect = next(f"{ci + 1:02d}·{pi + 1:02d}" for ci, c in enumerate(outline) for pi, x in enumerate(c["points"])
                  if x["id"] == ids["point"])
    assert knowledge["points"]["p1"]["no"] == expect and knowledge["points"]["p1"]["summary"]
    assert list(knowledge["sources"]) == ["s1"]  # 只存被引用的段落
    assert quote in knowledge["sources"]["s1"]["text"]
    blob = json.dumps(knowledge, ensure_ascii=False) + json.dumps(nodes, ensure_ascii=False) + json.dumps(
        list(edges.values()), ensure_ascii=False)
    assert ids["chunk"] not in blob and ids["point"] not in blob and kid not in blob  # 不暴露知识库内部 id
    assert nodes[ids["g1"]]["ending_citation"]["source"] == "s1" and nodes[ids["n0"]]["points"] == ["p1"]
    assert edges[ids["e1"]]["assessment"]["verdict"] == "violation" and edges[ids["e3"]]["condition"] == "pass"
    # 试玩草稿拿到的知识库部分和发布快照一致
    pv = a.get(f"/api/stories/{sid}/knowledge/preview").json()
    assert pv["knowledge"]["points"]["p1"]["no"] and pv["edges"][ids["e1"]]["assessment"]["point"] == "p1"
    b2, _ = register(app)
    assert b2.get(f"/api/stories/{sid}/knowledge/preview").status_code == 404

    # 发布一个版本（直接写快照），模拟员工游玩：选错出局一局；填写题答对一局（meta 里多余字段被丢弃）
    from inplay_engine.contracts import PublishedGraph  # noqa: F401  快照结构由 publish 服务生成，这里手工拼最小快照
    graph = {"story": {"title": "知识库测试"}, "characters": [], "start_node": ids["n0"], "knowledge": knowledge,
             "nodes": [{"id": ids[k], "title": t, "narration": "x", "image_url": None, "pos": {"x": 0, "y": 0},
                        **nodes[ids[k]], "is_ending": k in ("g1", "ok"),
                        "ending_type": {"g1": "bad", "ok": "good"}.get(k)}
                       for k, t in (("n0", "晚宴之后"), ("n1", "回复供应商"), ("g1", "出局"), ("ok", "好结局"))],
             "edges": [{"id": ids[k], "from": ids[f], "to": ids[t], "label": k, "sort_order": 0, **edges[ids[k]]}
                       for k, f, t in (("e1", "n0", "g1"), ("e2", "n0", "n1"), ("e3", "n1", "ok"), ("e4", "n1", "g1"))]}
    vid = _sql("""insert into story_versions (story_id, version_no, graph_json, title, draft_revision, publish_checks,
                                              node_count, ending_count)
                  values ($1, 1, $2::jsonb, '知识库测试', 0, '{}'::jsonb, 4, 1) returning id""", sid, json.dumps(graph))[0]["id"]
    _sql("update stories set current_version_id = $2, stage = 'published' where id = $1", sid, vid)

    def ev(t, seq, **kw):
        return {"event_id": str(uuid.uuid4()), "type": t, "seq": seq, **kw}

    p1 = new_client(app)
    p1.get(f"/api/play/{sid}")
    s1 = p1.post("/api/play/sessions", json={"story_id": sid, "version_id": str(vid)}).json()["session_id"]
    p1.post(f"/api/play/sessions/{s1}/events", json={"events": [
        ev("node_enter", 1, node_id=ids["n0"]), ev("node_exit", 2, node_id=ids["n0"], dwell_ms=8000),
        ev("choice", 3, node_id=ids["n0"], edge_id=ids["e1"]), ev("node_enter", 4, node_id=ids["g1"]),
        ev("ending_reach", 5, node_id=ids["g1"])]})
    p2 = new_client(app)
    p2.get(f"/api/play/{sid}")
    s2 = p2.post("/api/play/sessions", json={"story_id": sid, "version_id": str(vid)}).json()["session_id"]
    p2.post(f"/api/play/sessions/{s2}/events", json={"events": [
        ev("node_enter", 1, node_id=ids["n0"]), ev("choice", 2, node_id=ids["n0"], edge_id=ids["e2"]),
        ev("node_enter", 3, node_id=ids["n1"]),
        ev("choice", 4, node_id=ids["n1"], edge_id=ids["e3"],
           meta={"passed": True, "hits": ["申报", "婉拒"], "text": "我先申报再婉拒", "x": 1}),
        ev("node_enter", 5, node_id=ids["ok"]), ev("ending_reach", 6, node_id=ids["ok"])]})
    metas = [r["meta"] for r in _sql("select meta from play_events where session_id = $1::uuid and meta is not null", s2)]
    assert len(metas) == 1 and json.loads(metas[0]) == {"passed": True, "hits": ["申报", "婉拒"]}  # 不存玩家原文

    r = a.get(f"/api/analytics/stories/{sid}/report").json()
    st = r["stats"]
    assert st["sample"]["plays"] == 2 and st["sample"]["gameover_rate"] == 0.5 and not st["sample"]["enough"]
    pt = st["categories"][0]["points"][0]
    assert pt["choices"] == 3 and pt["correct_rate"] == 0.6667 and pt["violation_rate"] == 0.3333  # 两次选项 + 一次填写题
    assert st["input"]["pass_rate"] == 1.0 and st["gameover_reasons"][0]["reason"] == "违反了礼品规定"
    assert r["text"] is None and r["fingerprint"]

    # 给模型的输入：白名单字段，不含任何 uuid、版本号、时间戳
    data = report_svc.build_report_input("知识库测试", st)
    raw = json.dumps(data, ensure_ascii=False)
    assert not re.search(r"[0-9a-f]{8}-[0-9a-f]{4}-", raw) and "version" not in raw and not re.search(r"\d{4}-\d{2}-\d{2}T", raw)
    assert set(data) == {"domain", "story", "sample", "points", "top_mistakes", "gameover_reasons", "input_misses", "endings"}
    allowed = report_svc.allowed_numbers(data)
    assert report_svc.bad_numbers("出局率 50%，做对率 67%", allowed) == []
    assert report_svc.bad_numbers("出局率 73%，共 99 局", allowed) == ["73%", "99 局"]
    b, _ = register(app)
    assert b.get(f"/api/analytics/stories/{sid}/report").status_code == 404


def test_assessment_and_interaction_lock(app):
    a, _ = register(app)
    owner = a.get("/api/me").json()["id"]
    kid, _ = _kb_with_demo(a)
    sid, _, ids = _kb_story(owner, kid)
    r = a.patch(f"/api/edges/{ids['e2']}/assessment", json={"verdict": "risky", "rationale": "有风险", "lock": True})
    assert r.status_code == 200, r.text
    assert r.json()["edge"]["assessment"]["verdict"] == "risky" and r.json()["edge"]["assessment"]["locked_by_author"]
    r = a.patch(f"/api/nodes/{ids['n1']}/interaction", json={"interaction": {
        "prompt": "写下处理方式", "answer_rule": {"match": "keywords", "must_include": [["申报"], ["", "退回"]]}}, "lock": True})
    it = r.json()["node"]["interaction"]
    assert it["answer_rule"]["must_include"] == [["申报"], ["退回"]] and it["locked_by_author"]
    b, _ = register(app)
    assert b.patch(f"/api/edges/{ids['e2']}/assessment", json={"verdict": "risky"}).status_code == 404
    g = a.get(f"/api/stories/{sid}/graph").json()
    assert any(i["code"] == "point_uncovered" or i["severity"] == "warn" for i in g["report"]["issues"]) or g["report"]["ok"]
