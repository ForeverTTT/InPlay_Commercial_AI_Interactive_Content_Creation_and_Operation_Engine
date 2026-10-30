"""后端端到端冒烟测试：账号 → 想法 → 角色 → 故事线 → 编辑 → 画面 → 发布 → 游玩 → 统计 → 权限隔离 → 清理。

需要先启动 API 和两个 worker（pnpm dev --fake 最快，不花钱，约 2 分钟），并且 EMAIL_PROVIDER=console
（开发模式下发验证码接口会直接返回验证码）。
- 用两个一次性测试账号（smoke+随机@example.com）；故事以"不公开"发布，不出现在社区；最后删除故事。
用法：uv run python scripts/smoke_api.py [--base http://localhost:8000]
"""
from __future__ import annotations

import argparse
import sys
import time
import uuid

import httpx

ok_count = 0


def check(cond, msg):
    global ok_count
    if not cond:
        print(f"  ✗ {msg}")
        sys.exit(1)
    ok_count += 1
    print(f"  ✓ {msg}")


def wait_job(c, job_id, timeout=900):
    t = time.time()
    while time.time() - t < timeout:
        r = c.get(f"/api/jobs/{job_id}")
        if r.status_code == 200 and r.json()["status"] in ("done", "failed", "cancelled"):
            return r.json()
        time.sleep(1.5)
    raise TimeoutError(job_id)


def client(base: str) -> httpx.Client:
    return httpx.Client(base_url=base, timeout=120)


def register(base: str, name: str) -> tuple[httpx.Client, str]:
    c = client(base)
    email = f"smoke+{uuid.uuid4().hex[:10]}@example.com"
    r = c.post("/api/auth/email-code", json={"email": email, "purpose": "register"})
    assert r.status_code == 200 and r.json().get("dev_code"), f"发验证码失败（需要 EMAIL_PROVIDER=console）：{r.text}"
    code = r.json()["dev_code"]
    r = c.post("/api/auth/register", json={"username": name, "email": email, "code": code, "password": "smoke1234"})
    assert r.status_code == 200, r.text
    return c, email


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://localhost:8000")
    args = ap.parse_args()
    base = args.base
    suffix = uuid.uuid4().hex[:6]

    print("账号")
    anon = client(base)
    check(anon.get("/api/healthz").json()["db"] == "ok", "healthz")
    r = anon.get("/api/me")
    check(r.status_code == 401 and r.json()["error"]["code"] == "unauthorized", "没登录访问 /api/me → 401")
    check(anon.get("/api/auth/me").json()["user"] is None, "没登录时 /api/auth/me 返回 null")
    check(anon.post("/api/stories", json={"idea": "一个刚到德国的留学生，第一周要办落户"}).status_code == 401, "没登录不能创作 → 401")
    email = f"smoke+{uuid.uuid4().hex[:10]}@example.com"
    r = anon.post("/api/auth/email-code", json={"email": email, "purpose": "register"})
    check(r.status_code == 200 and len(r.json().get("dev_code", "")) == 6, "发注册验证码（开发模式返回验证码）")
    code = r.json()["dev_code"]
    r = anon.post("/api/auth/email-code", json={"email": email, "purpose": "register"})
    check(r.status_code == 429, "60 秒内重复发验证码 → 429")
    r = anon.post("/api/auth/register", json={"username": f"smoke_{suffix}", "email": email, "code": "000000" if code != "000000" else "111111",
                                              "password": "smoke1234"})
    check(r.status_code == 400 and r.json()["error"]["code"] == "code_invalid", "验证码错误 → code_invalid")
    r = anon.post("/api/auth/register", json={"username": f"smoke_{suffix}", "email": email, "code": code, "password": "short"})
    check(r.status_code == 422 and r.json()["error"]["code"] == "validation_error", "密码太弱 → 422")
    c = client(base)
    r = c.post("/api/auth/register", json={"username": f"smoke_{suffix}", "email": email, "code": code, "password": "smoke1234"})
    check(r.status_code == 200 and "inplay_session" in c.cookies, "注册成功并登录（httpOnly 会话 cookie）")
    check(c.get("/api/auth/me").json()["user"]["username"] == f"smoke_{suffix}", "当前用户")
    other_email = f"smoke+{uuid.uuid4().hex[:10]}@example.com"
    r = anon.post("/api/auth/email-code", json={"email": other_email, "purpose": "register"})
    r = anon.post("/api/auth/register", json={"username": f"smoke_{suffix}", "email": other_email,
                                              "code": r.json()["dev_code"], "password": "smoke1234"})
    check(r.status_code == 409 and r.json()["error"]["code"] == "username_taken", "用户名重复 → username_taken")
    r = client(base).post("/api/auth/login", json={"login": email, "password": "wrong1234"})
    check(r.status_code == 400 and r.json()["error"]["code"] == "invalid_credentials", "密码错误 → 账号或密码不正确")
    c2 = client(base)
    r = c2.post("/api/auth/login", json={"login": f"SMOKE_{suffix}", "password": "smoke1234"})
    check(r.status_code == 200, "用户名登录（不区分大小写）")
    c2.post("/api/auth/logout")
    check(c2.get("/api/me").status_code == 401, "登出后会话失效")
    r = client(base).post("/api/auth/login", json={"login": email, "password": "smoke1234"},
                          headers={"Origin": "https://evil.example.com"})
    check(r.status_code == 403, "跨站来源的写请求 → 403")
    other, _ = register(base, f"smoke2_{suffix}")
    check(other.get("/api/auth/me").json()["user"]["username"] == f"smoke2_{suffix}", "第二个测试账号")

    print("创建故事")
    r = c.post("/api/stories", json={"idea": "短"})
    check(r.status_code == 422, "想法太短 → 422")
    r = c.post("/api/stories", json={"idea": "一个刚到德国的留学生，第一周要办落户、开户、租房，还差点遇到租房诈骗"})
    check(r.status_code == 201, "创建故事")
    sid, job = r.json()["story"]["id"], r.json()["job"]
    check(other.get(f"/api/jobs/{job['id']}").status_code == 404, "别人看不到我的任务")
    check(other.get(f"/api/jobs/{job['id']}/stream").status_code == 404, "别人连不上我的任务进度流")
    j = wait_job(c, job["id"])
    check(j["status"] == "done", f"设定和角色生成完成（{j['status']} {j.get('error')}）")
    snap = c.get(f"/api/stories/{sid}/graph").json()
    check(snap["stage"] == "characters" and len(snap["characters"]) >= 3, f"stage=characters，{len(snap['characters'])} 个角色")
    check(all(ch["avatar_url"] for ch in snap["characters"]), "头像全部生成")
    check(other.get(f"/api/stories/{sid}").status_code == 404, "别人的故事 → 404")
    check(other.patch(f"/api/stories/{sid}", json={"title": "x"}).status_code == 404, "别人改我的故事 → 404")
    check(other.patch(f"/api/characters/{snap['characters'][0]['id']}", json={"bio": "x"}).status_code == 404, "别人改我的角色 → 404")
    avatar = snap["characters"][0]["avatar_url"]
    check(c.get(avatar).status_code == 200, "作者能看草稿里的图片")
    check(other.get(avatar).status_code == 404 and anon.get(avatar).status_code == 404, "别人看不到未发布的草稿图片")

    print("角色")
    r = c.post(f"/api/stories/{sid}/characters", json={"name": "新角色", "role": "邻居"})
    check(r.status_code == 200, "新增角色")
    new_c = r.json()
    r = c.post(f"/api/stories/{sid}/characters/confirm")
    check(r.status_code == 409 and r.json()["error"]["code"] == "confirm_blocked", "新角色没头像时确认 → confirm_blocked")
    c.delete(f"/api/characters/{new_c['id']}")
    r = c.patch(f"/api/stories/{sid}", json={"tone": "轻松幽默"})
    check(r.status_code == 200, "锁定前可以改基调")
    r = c.post(f"/api/stories/{sid}/characters/confirm")
    check(r.status_code == 200 and r.json()["job"], "确认角色 → 投递故事线任务")
    r = c.patch(f"/api/characters/{snap['characters'][0]['id']}", json={"bio": "x"})
    check(r.status_code == 409 and r.json()["error"]["code"] == "characters_locked", "锁定后改角色 → characters_locked")
    r = c.patch(f"/api/stories/{sid}", json={"art_style": "水彩"})
    check(r.status_code == 409, "锁定后改画风 → 409")
    r = c.patch(f"/api/stories/{sid}", json={"title": "冒烟测试"})
    check(r.status_code == 200 and r.json()["story"]["title"] == "冒烟测试", "锁定后仍可改标题")
    active = c.get(f"/api/stories/{sid}/jobs/active").json()
    j = wait_job(c, active[0]["id"]) if active else {"status": "done"}
    check(j["status"] == "done", f"故事线生成完成（{j.get('error')}）")
    snap = c.get(f"/api/stories/{sid}/graph").json()
    g = snap["graph"]
    check(snap["stage"] == "storyline" and len(g["nodes"]) >= 12, f"stage=storyline，{len(g['nodes'])} 个节点，{len(g['edges'])} 条边")
    check(snap["report"]["ok"], "结构校验通过")

    print("编辑地图")
    rev = snap["revision"]
    start = next(n for n in g["nodes"] if n["is_start"])
    r = c.post(f"/api/stories/{sid}/nodes", json={"revision": rev - 1, "title": "冲突测试"})
    check(r.status_code == 409 and r.json()["error"]["code"] == "revision_conflict", "旧 revision → 409")
    check(other.post(f"/api/stories/{sid}/nodes", json={"revision": rev, "title": "x"}).status_code == 404, "别人往我的地图加节点 → 404")
    r = c.post(f"/api/stories/{sid}/nodes", json={"revision": rev, "title": "新的岔路", "pos": {"x": 10, "y": 20}})
    check(r.status_code == 200, "新增节点")
    nn, rev = r.json()["node"], r.json()["revision"]
    check(other.delete(f"/api/nodes/{nn['id']}", params={"revision": rev}).status_code == 404, "别人删我的节点 → 404")
    ending = next(n for n in g["nodes"] if n["is_ending"])
    r = c.post(f"/api/stories/{sid}/edges", json={"revision": rev, "from_node": ending["id"], "to_node": nn["id"], "label": "x"})
    check(r.status_code == 409 and r.json()["error"]["code"] == "graph_rule_violation", "结局加出边 → graph_rule_violation")
    succ = next(e for e in g["edges"] if e["from_node"] == start["id"])
    r = c.post(f"/api/stories/{sid}/edges", json={"revision": rev, "from_node": succ["to_node"], "to_node": start["id"], "label": "回去"})
    check(r.status_code == 409, "会形成环的边 → 409")
    r = c.post(f"/api/stories/{sid}/edges", json={"revision": rev, "from_node": start["id"], "to_node": nn["id"], "label": "去看看新路"})
    check(r.status_code == 200, "新增选项")
    rev = r.json()["revision"]
    r = c.patch(f"/api/nodes/{nn['id']}", json={"revision": rev, "narration": "你走到一条从没见过的小路。"})
    check(r.status_code == 200 and r.json()["node"]["image_status"] == "dirty", "改场景描述 → 待重绘")
    rev = r.json()["revision"]
    target = next(n for n in g["nodes"] if not n["is_start"] and not n["is_ending"])
    r = c.patch(f"/api/nodes/{target['id']}", json={"revision": rev, "title": "改个标题"})
    check(r.status_code == 200 and r.json()["node"]["image_status"] == target["image_status"], "只改标题 → 不需要重绘")
    rev = r.json()["revision"]
    r = c.post(f"/api/stories/{sid}/storyline/confirm", json={"revision": rev})
    check(r.status_code == 409 and r.json()["error"]["code"] == "confirm_blocked", "有错误时确认故事线 → confirm_blocked")
    r = c.delete(f"/api/nodes/{nn['id']}", params={"revision": rev})
    check(r.status_code == 200, "删除节点（相连的边一起删）")
    rev = r.json()["revision"]
    r = c.put(f"/api/stories/{sid}/positions", json={"positions": [{"node_id": start["id"], "x": 0, "y": 0}]})
    check(r.status_code == 204, "保存坐标（不增加 revision）")
    check(c.get(f"/api/stories/{sid}").json()["revision"] == rev, "拖动后 revision 不变")
    r = c.post(f"/api/nodes/{target['id']}/fill", json={"instruction": "更紧张"})
    check(r.status_code == 200, "续写这一段")
    j = wait_job(c, r.json()["id"])
    check(j["status"] == "done", "续写完成")
    rev = c.get(f"/api/stories/{sid}").json()["revision"]
    r = c.post(f"/api/stories/{sid}/storyline/confirm", json={"revision": rev})
    check(r.status_code == 200 and r.json()["job"], "确认故事线 → 画面任务")
    j = wait_job(c, r.json()["job"]["id"])
    check(j["status"] == "done", f"画面生成完成（{j.get('error')}）")
    snap = c.get(f"/api/stories/{sid}/graph").json()
    check(snap["stage"] == "rendered", "stage=rendered")
    img = snap["graph"]["nodes"][0]["image_url"]
    r = c.get(img)
    check(r.status_code == 200 and r.headers["content-type"] == "image/webp", f"图片接口 webp（{len(r.content)} 字节）")
    check(anon.get(img).status_code == 404, "发布前游客看不到场景图")

    print("发布（不公开，只能通过链接）")
    rev = snap["revision"]
    check(other.post(f"/api/stories/{sid}/publish/check", json={"revision": rev}).status_code == 404, "别人不能发布我的故事")
    r = c.post(f"/api/stories/{sid}/publish/check", json={"revision": rev})
    check(r.status_code == 200 and r.json()["ok"], f"发布前检查通过 {r.json().get('issues')}")
    cover = snap["graph"]["nodes"][1]["id"]
    r = c.post(f"/api/stories/{sid}/publish", json={"revision": rev, "cover_node_id": cover, "title": "冒烟测试",
                                                    "logline": "自动测试用的故事，测试结束后删除", "visibility": "unlisted",
                                                    "positions": []})
    check(r.status_code == 200 and r.json()["version_no"] == 1, f"发布 v1：{r.json().get('share_url')}")
    d = c.get(f"/api/stories/{sid}").json()
    check(d["stage"] == "published" and not d["has_unpublished_changes"], "stage=published，没有未发布的修改")
    snap2 = c.get(f"/api/stories/{sid}/graph").json()
    check(all(n.get("pos") for n in snap2["graph"]["nodes"]), "发布时把坐标写回草稿（编辑视图和数据视图一致）")
    com = anon.get("/api/community/stories?sort=new").json()
    check(not any(x["id"] == sid for x in com["items"]), "不公开的故事不出现在社区")
    r = anon.get(img)
    check(r.status_code == 200 and "immutable" in r.headers["cache-control"], "发布后场景图公开 + 长期缓存")

    print("游玩和埋点（没登录的访客）")
    p = client(base)
    pl = p.get(f"/api/play/{sid}").json()
    check(not pl["is_author"] and pl["graph"]["start_node"] and "inplay_vid" in p.cookies, "访客拿到快照和访客 cookie")
    gj = pl["graph"]
    sess = p.post("/api/play/sessions", json={"story_id": sid, "version_id": pl["version_id"], "source": "link"}).json()["session_id"]
    cur, seq, evs, path = gj["start_node"], 0, [], []
    by_from = {}
    for e in gj["edges"]:
        by_from.setdefault(e["from"], []).append(e)
    ends = {n["id"] for n in gj["nodes"] if n["is_ending"]}
    while True:
        seq += 1
        evs.append({"event_id": str(uuid.uuid4()), "type": "node_enter", "node_id": cur, "seq": seq})
        path.append(cur)
        if cur in ends:
            seq += 1
            evs.append({"event_id": str(uuid.uuid4()), "type": "ending_reach", "node_id": cur, "seq": seq})
            break
        e = by_from[cur][0]
        seq += 1
        evs.append({"event_id": str(uuid.uuid4()), "type": "node_exit", "node_id": cur, "seq": seq, "dwell_ms": 3000})
        seq += 1
        evs.append({"event_id": str(uuid.uuid4()), "type": "choice", "node_id": cur, "edge_id": e["id"], "seq": seq})
        cur = e["to"]
    r = p.post(f"/api/play/sessions/{sess}/events", json={"events": list(reversed(evs))})
    check(r.status_code == 200 and r.json()["accepted"] == len(evs), "乱序批量上报")
    r = p.post(f"/api/play/sessions/{sess}/events", json={"events": evs})
    check(r.json()["accepted"] == 0, "重复上报被去重")
    r = other.post(f"/api/play/sessions/{sess}/events", json={"events": evs})
    check(r.status_code == 403, "别人往我的这一局上报 → 403")
    s2 = p.post("/api/play/sessions", json={"story_id": sid, "version_id": pl["version_id"], "source": "community"}).json()["session_id"]
    check(p.post(f"/api/play/sessions/{s2}/end", json={"reason": "restart"}).status_code == 204, "重新开始 → abandoned")
    a = c.post("/api/play/sessions", json={"story_id": sid, "version_id": pl["version_id"], "source": "direct"})
    check(a.status_code == 201, "作者自己玩（不计入统计）")
    o = other.get(f"/api/play/{sid}").json()
    so = other.post("/api/play/sessions", json={"story_id": sid, "version_id": o["version_id"], "source": "link"}).json()["session_id"]
    oe = [{"event_id": str(uuid.uuid4()), "type": "node_enter", "node_id": gj["start_node"], "seq": 1}]
    other.post(f"/api/play/sessions/{so}/events", json={"events": oe})

    print("统计（只能看自己的作品）")
    sm = c.get(f"/api/analytics/stories/{sid}/summary").json()
    check(sm["plays"] == 3 and sm["players"] == 2, f"游玩 {sm['plays']} 局、玩家 {sm['players']} 人（作者的局不算）")
    check(abs(sm["completion_rate"] - 0.5) < 1e-6, f"完成率 {sm['completion_rate']}（1 完成 / 2 已结束）")
    check(sm["sources"]["link"] == 2 and sm["sources"]["community"] == 1, "来源分布")
    es = c.get(f"/api/analytics/stories/{sid}/edges").json()
    chosen = [e for e in es if e["choices"] > 0]
    check(len(chosen) == len(path) - 1, f"边流量：{len(chosen)} 条边有人走")
    check(all(e["share_in_node"] == 1.0 for e in chosen), "起点内占比")
    mp = c.get(f"/api/analytics/stories/{sid}/map").json()
    check(mp["graph"] and mp["top_paths"] and mp["top_paths"][0]["path"] == path, "地图数据视图 + 热门路线")
    ov = c.get("/api/analytics/overview").json()
    check(any(w["story_id"] == sid for w in ov["works"]), "全部作品")
    for path_ in ("summary", "edges", "nodes", "map", "trend"):
        check(other.get(f"/api/analytics/stories/{sid}/{path_}").status_code == 404, f"别人看我的统计（{path_}）→ 404")
    check(not any(w["story_id"] == sid for w in other.get("/api/analytics/overview").json()["works"]), "别人的作品总览里没有我的作品")
    check(not any(s["id"] == sid for s in other.get("/api/me/stories").json()), "别人的我的作品里没有我的作品")
    check(anon.get(f"/api/analytics/stories/{sid}/summary").status_code == 401, "没登录看统计 → 401")
    check(p.get("/api/me/plays").status_code == 401, "访客没有我的游玩（要登录）")
    check(any(x["story"]["id"] == sid for x in other.get("/api/me/plays").json()), "登录用户的我的游玩")

    print("发布后修改和清理")
    snap = c.get(f"/api/stories/{sid}/graph").json()
    n0 = next(n for n in snap["graph"]["nodes"] if not n["is_ending"])
    c.patch(f"/api/nodes/{n0['id']}", json={"revision": snap["revision"], "title": n0["title"] + "·改"})
    check(c.get(f"/api/stories/{sid}").json()["has_unpublished_changes"], "改草稿后有未发布的修改")
    check(other.delete(f"/api/stories/{sid}").status_code == 404, "别人删我的故事 → 404")
    c.patch(f"/api/stories/{sid}", json={"visibility": "delisted"})
    check(p.get(f"/api/play/{sid}").status_code == 404, "下架后不能玩")
    c.delete(f"/api/stories/{sid}")
    check(c.get(f"/api/stories/{sid}").status_code == 404, "删除后 404")
    print(f"\n全部通过：{ok_count} 项")


if __name__ == "__main__":
    main()
