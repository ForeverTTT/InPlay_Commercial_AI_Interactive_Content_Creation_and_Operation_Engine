"""界面设计 v3 需要的后端功能：社区卡片的类型 / 副标题 / 角色、作品总览、结局平均数据、结局占比、回退局、已解锁结局。"""
from __future__ import annotations

import json
import uuid

from .conftest import new_client, register
from .test_isolation import _sql


def _story(owner_id: str) -> tuple[str, str, dict]:
    """直接写库造一个公开的小故事：起点 → 两个结局，5 位角色。"""
    sid, n0, n1, n2, e1, e2 = (str(uuid.uuid4()) for _ in range(6))
    cast = [{"id": str(uuid.uuid4()), "name": f"角色{i}", "role": "配角", "bio": "简介", "avatar_url": None} for i in range(5)]
    graph = {"story": {"title": "回退测试", "genre": "留学", "tagline": "A Story of Arrival", "tone": "紧张而温暖"},
             "characters": cast, "start_node": n0,
             "nodes": [{"id": n0, "title": "失约的接机", "narration": "x", "image_url": None, "pos": {"x": 0, "y": 0}},
                       {"id": n1, "title": "好", "narration": "x", "image_url": None, "is_ending": True, "ending_type": "good", "pos": {"x": 300, "y": 0}},
                       {"id": n2, "title": "坏", "narration": "x", "image_url": None, "is_ending": True, "ending_type": "bad", "pos": {"x": 300, "y": 150}}],
             "edges": [{"id": e1, "from": n0, "to": n1, "label": "走", "sort_order": 0},
                       {"id": e2, "from": n0, "to": n2, "label": "留", "sort_order": 1}]}
    _sql("""insert into stories (id, owner_id, idea, title, stage, visibility)
            values ($1, $2, '回退测试的想法', '回退测试', 'published', 'public')""", sid, owner_id)
    vid = _sql("""insert into story_versions (story_id, version_no, graph_json, title, draft_revision, publish_checks, node_count, ending_count)
                  values ($1, 1, $2::jsonb, '回退测试', 0, '{}'::jsonb, 3, 2) returning id""", sid, json.dumps(graph))[0]["id"]
    _sql("update stories set current_version_id = $2 where id = $1", sid, vid)
    return sid, str(vid), {"n0": n0, "n1": n1, "n2": n2, "e1": e1, "e2": e2}


def _ev(type_: str, seq: int, **kw) -> dict:
    return {"event_id": str(uuid.uuid4()), "type": type_, "seq": seq, **kw}


def _play_to(client, sid: str, vid: str, ids: dict, edge: str, ending: str) -> str:
    client.get(f"/api/play/{sid}")
    sess = client.post("/api/play/sessions", json={"story_id": sid, "version_id": vid, "source": "community"}).json()["session_id"]
    evs = [_ev("session_start", 1), _ev("node_enter", 2, node_id=ids["n0"]),
           _ev("node_exit", 3, node_id=ids["n0"], dwell_ms=12000), _ev("choice", 4, node_id=ids["n0"], edge_id=ids[edge]),
           _ev("node_enter", 5, node_id=ids[ending]), _ev("ending_reach", 6, node_id=ids[ending])]
    assert client.post(f"/api/play/sessions/{sess}/events", json={"events": evs}).json()["accepted"] == 6
    return sess


def test_community_card_has_genre_tagline_cast(app):
    a, _ = register(app)
    sid, _, _ = _story(a.get("/api/me").json()["id"])
    card = new_client(app).get(f"/api/community/stories/{sid}").json()
    assert (card["genre"], card["tagline"], card["tone"]) == ("留学", "A Story of Arrival", "紧张而温暖")
    assert card["start_title"] == "失约的接机"
    assert len(card["cast"]) == 4 and card["cast_count"] == 5
    assert {"id", "name", "role", "bio", "avatar_url"} <= set(card["cast"][0])


def test_rewind_progress_shares_and_overview(app):
    a, _ = register(app)
    sid, vid, ids = _story(a.get("/api/me").json()["id"])
    v = new_client(app)
    first = _play_to(v, sid, vid, ids, "e1", "n1")

    # 回退局：路线截到分岔点，接着选另一条路
    r = v.post("/api/play/sessions", json={"story_id": sid, "version_id": vid, "source": "community",
                                           "parent_session_id": first, "branch_node_id": ids["n0"]})
    assert r.status_code == 201
    rw = r.json()["session_id"]
    row = _sql("select path, parent_session_id, branch_node from play_sessions where id = $1::uuid", rw)[0]
    assert [str(x) for x in row["path"]] == [ids["n0"]] and str(row["parent_session_id"]) == first
    evs = [_ev("session_start", 1), _ev("node_exit", 2, node_id=ids["n0"], dwell_ms=5000),
           _ev("choice", 3, node_id=ids["n0"], edge_id=ids["e2"]), _ev("node_enter", 4, node_id=ids["n2"]),
           _ev("ending_reach", 5, node_id=ids["n2"])]
    assert v.post(f"/api/play/sessions/{rw}/events", json={"events": evs}).json()["accepted"] == 5

    # 别人的局不能拿来回退；分岔点必须在原来的路线上
    other = new_client(app)
    other.get(f"/api/play/{sid}")
    assert other.post("/api/play/sessions", json={"story_id": sid, "version_id": vid, "parent_session_id": first,
                                                  "branch_node_id": ids["n0"]}).status_code >= 400
    assert v.post("/api/play/sessions", json={"story_id": sid, "version_id": vid, "parent_session_id": first,
                                              "branch_node_id": ids["n2"]}).status_code >= 400

    # 已解锁结局：回退局也算；没有身份的请求返回空列表，也不下发访客 cookie
    prog = v.get(f"/api/play/{sid}/progress").json()
    assert set(prog["endings"]) == {ids["n1"], ids["n2"]}
    assert set(prog["visited_nodes"]) == {ids["n0"], ids["n1"], ids["n2"]} and set(prog["visited_edges"]) == {ids["e1"], ids["e2"]}
    assert len(prog["sessions"]) == 2 and sum(x["rewind"] for x in prog["sessions"]) == 1
    anon = new_client(app)
    r = anon.get(f"/api/play/{sid}/progress")
    assert r.json()["endings"] == [] and r.json()["sessions"] == [] and "set-cookie" not in r.headers

    # 结局占比：只算正式局，回退局不计
    shares = anon.get(f"/api/play/{sid}/endings").json()
    assert shares["completed"] == 1 and shares["endings"][ids["n1"]] == 1.0 and shares["endings"][ids["n2"]] == 0.0

    # 作品总览：回退局不计入局数；带版本号、场景数、结局数、最近一局、30 天趋势
    w = next(x for x in a.get("/api/analytics/overview").json()["works"] if x["story_id"] == sid)
    assert (w["plays"], w["version_no"], w["nodes"], w["endings"]) == (1, 1, 3, 2)
    assert w["last_played_at"] and len(w["trend30d"]) == 30 and w["trend30d"][-1] == 1 and w["drop_rate"] == 0.0

    # 每个结局的平均到达时长和经过场景数
    ends = {e["node_id"]: e for e in a.get(f"/api/analytics/stories/{sid}/summary").json()["endings"]}
    assert ends[ids["n1"]]["count"] == 1 and ends[ids["n1"]]["avg_nodes"] == 2.0 and ends[ids["n1"]]["avg_duration_ms"] is not None
    assert ends[ids["n2"]]["count"] == 0 and ends[ids["n2"]]["avg_nodes"] is None
