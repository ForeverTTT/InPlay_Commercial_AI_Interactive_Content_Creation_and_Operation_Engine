"""示范故事（工程架构设计 16.19 AC-M19-01；界面设计第 10 节"社区还没有故事 → 显示几个官方示范故事"）。

三个命令：
  uv run python scripts/seed.py                 导入 db/seed/*.json 里的示范故事并发布（幂等：已存在的跳过）
  uv run python scripts/seed.py generate        用正在运行的服务（pnpm dev，真实模型）从想法生成示范故事，发布后导出到 db/seed/
  uv run python scripts/seed.py export <故事id> <名字>   把数据库里的一个故事（含图片）导出成 db/seed/<名字>.json

示范故事的作者是一个固定的系统游客"InPlay 示范"（profiles.is_system = true）。
导出文件里包含图片（base64 的 webp），导入不需要调用任何模型，组员拿到仓库就能玩到示范故事。
"""
from __future__ import annotations

import argparse
import asyncio
import base64
import json
import sys
import time
from pathlib import Path

import asyncpg
import httpx

ROOT = Path(__file__).resolve().parent.parent
SEED_DIR = ROOT / "db" / "seed"
OFFICIAL_ID = "00000000-0000-4000-8000-00000000a001"
OFFICIAL_NAME = "InPlay 示范"

DEMOS = [
    ("study-abroad", "一个刚到德国的留学生，第一周差点遇到租房诈骗，要在几天内找到靠谱的住处，还要学会分辨谁值得信任"),
    ("old-town", "在泉州老城迷路的游客，跟着一张旧明信片寻找一家百年茶铺，途中认识了老街上的手艺人和他们的故事"),
    ("bank-teller", "新入职的银行柜员第一次独自接待一位情绪激动、坚持要大额转账的老人，需要在规定流程和人情之间判断这是不是电信诈骗"),
]


def _dsn() -> str:
    from dotenv import dotenv_values

    env = dotenv_values(ROOT / ".env")
    # 脚本用 transaction pooler（6543）：session pooler 每个项目最多 15 个客户端，pnpm dev 已经占了 11 个
    dsn = env.get("DATABASE_URL") or env.get("DATABASE_URL_DIRECT")
    if not dsn:
        sys.exit("✗ .env 里没有 DATABASE_URL_DIRECT / DATABASE_URL")
    return dsn


async def _connect() -> asyncpg.Connection:
    conn = await asyncpg.connect(_dsn(), timeout=30, statement_cache_size=0)
    await conn.set_type_codec("jsonb", encoder=json.dumps, decoder=json.loads, schema="pg_catalog")
    return conn


# —— 导出 ——
def _row(r: asyncpg.Record, skip: tuple[str, ...] = ()) -> dict:
    out = {}
    for k, v in dict(r).items():
        if k in skip:
            continue
        if hasattr(v, "isoformat"):
            v = v.isoformat()
        elif isinstance(v, list):
            v = [str(x) if not isinstance(x, (str, int, float, dict, list, type(None))) else x for x in v]
        elif v is not None and not isinstance(v, (str, int, float, bool, dict, list)):
            v = str(v)
        out[k] = v
    return out


async def export(story_id: str, name: str) -> Path:
    conn = await _connect()
    try:
        story = await conn.fetchrow("select id, idea, title, logline, visibility from stories where id = $1 and deleted_at is null", story_id)
        if not story:
            sys.exit(f"✗ 找不到故事 {story_id}")
        brief = await conn.fetchval("""select b.brief from story_briefs b join stories s on s.id = b.story_id
                                       where s.id = $1 and b.version = s.current_brief_version""", story_id)
        chars = await conn.fetch("select * from characters where story_id = $1 order by sort_order", story_id)
        nodes = await conn.fetch("select * from nodes where story_id = $1", story_id)
        edges = await conn.fetch("select * from edges where story_id = $1", story_id)
        asset_ids = [r["avatar_asset_id"] for r in chars if r["avatar_asset_id"]] + [r["image_asset_id"] for r in nodes if r["image_asset_id"]]
        assets = await conn.fetch("select * from assets where id = any($1::uuid[]) and status = 'ready'", asset_ids)
    finally:
        await conn.close()
    data = {
        "name": name,
        "story": _row(story),
        "brief": brief,
        "characters": [_row(r, ("created_at", "updated_at")) for r in chars],
        "nodes": [_row(r, ("created_at", "updated_at")) for r in nodes],
        "edges": [_row(r, ("created_at", "updated_at")) for r in edges],
        "assets": [{**_row(r, ("data", "created_at")), "data_b64": base64.b64encode(r["data"]).decode()} for r in assets],
    }
    SEED_DIR.mkdir(parents=True, exist_ok=True)
    path = SEED_DIR / f"{name}.json"
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    print(f"  ✓ 已导出 {path.name}（{len(nodes)} 个节点、{len(assets)} 张图，{path.stat().st_size // 1024} KB）")
    return path


# —— 导入 ——
async def _import_one(conn: asyncpg.Connection, data: dict) -> str | None:
    s = data["story"]
    sid = s["id"]
    if await conn.fetchval("select 1 from stories where id = $1 and deleted_at is null", sid):
        print(f"  · {data['name']}：已存在，跳过")
        return None
    async with conn.transaction():
        await conn.execute("""insert into profiles (id, nickname, is_system) values ($1, $2, true)
                              on conflict (id) do update set nickname = excluded.nickname, is_system = true""", OFFICIAL_ID, OFFICIAL_NAME)
        await conn.execute("delete from stories where id = $1", sid)  # 删掉软删除的旧副本
        await conn.execute("""insert into stories (id, owner_id, idea, title, logline, stage, visibility, last_step)
                              values ($1, $2, $3, $4, $5, 'storyline_confirmed', 'public', 'publish')""",
                           sid, OFFICIAL_ID, s["idea"], s["title"], s["logline"])
        await conn.execute("""insert into story_briefs (story_id, version, brief, source, hash) values ($1, 1, $2, 'ai', 'seed')""",
                           sid, data["brief"])
        for a in data["assets"]:
            await conn.execute("""insert into assets (id, story_id, owner_kind, owner_id, content_type, data, prompt, seed, provider,
                                  model, width, height, bytes, status) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'ready')""",
                               a["id"], sid, a["owner_kind"], a["owner_id"], a["content_type"], base64.b64decode(a["data_b64"]),
                               a.get("prompt"), a.get("seed"), a.get("provider"), a.get("model"), a.get("width"), a.get("height"), a.get("bytes"))
        for c in data["characters"]:
            await conn.execute("""insert into characters (id, story_id, key, name, role, narrative_function, personality, motivation, secret,
                                  speech_style, relationships, bio, appearance, is_user_created, sort_order, avatar_asset_id)
                                  values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)""",
                               c["id"], sid, c["key"], c["name"], c["role"], c["narrative_function"], c["personality"], c["motivation"],
                               c["secret"], c["speech_style"], c["relationships"], c["bio"], c["appearance"], c["is_user_created"],
                               c["sort_order"], c["avatar_asset_id"])
        for n in data["nodes"]:
            await conn.execute("""insert into nodes (id, story_id, key, title, summary, act_ref, beat_ref, narration, lines, character_ids, mood,
                                  choice_setup, visual_brief, is_start, is_ending, ending_type, content_status, image_status, image_asset_id,
                                  source, pos_x, pos_y) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::uuid[], $11, $12, $13, $14, $15, $16,
                                  $17, $18, $19, $20, $21, $22)""",
                               n["id"], sid, n["key"], n["title"], n["summary"], n["act_ref"], n["beat_ref"], n["narration"], n["lines"],
                               n["character_ids"], n["mood"], n["choice_setup"], n["visual_brief"], n["is_start"], n["is_ending"],
                               n["ending_type"], n["content_status"], n["image_status"], n["image_asset_id"], n["source"], n["pos_x"], n["pos_y"])
        for e in data["edges"]:
            await conn.execute("""insert into edges (id, story_id, key, from_node, to_node, label, sort_order, source)
                                  values ($1, $2, $3, $4, $5, $6, $7, $8)""",
                               e["id"], sid, e["key"], e["from_node"], e["to_node"], e["label"], e["sort_order"], e["source"])
        await conn.execute("""update stories set current_brief_version = 1, characters_locked_at = now(), stage = 'rendered', revision = 1
                              where id = $1""", sid)
    return sid


async def import_all() -> None:
    files = sorted(SEED_DIR.glob("*.json"))
    if not files:
        print("db/seed/ 里还没有示范故事。先运行 pnpm dev，再运行 uv run python scripts/seed.py generate 生成。")
        return
    conn = await _connect()
    created: list[tuple[str, dict]] = []
    try:
        for f in files:
            data = json.loads(f.read_text(encoding="utf-8"))
            sid = await _import_one(conn, data)
            if sid:
                created.append((sid, data))
    finally:
        await conn.close()
    if not created:
        return
    # 发布：直接调用后端的 PublishService（同一套校验、内容安全检查和快照组装）
    from app.db.session import create_pool
    from app.schemas import PublishIn
    from app.services import publish

    pool = await create_pool(_dsn(), min_size=1, max_size=2)
    try:
        for sid, data in created:
            story = await pool.fetchrow("select * from stories where id = $1", sid)
            start = next((n for n in data["nodes"] if n["is_start"] and n["image_asset_id"]), None)
            cover = start or next(n for n in data["nodes"] if n["image_asset_id"])
            brief = data["brief"]
            req = PublishIn(revision=1, cover_node_id=cover["id"], title=brief["title"][:30], logline=(brief.get("logline") or "")[:80],
                            visibility="public", positions=[])
            v = await publish.publish(pool, story, req, "http://localhost:3000", skip_moderation=True)
            print(f"  ✓ {data['name']}：已发布「{brief['title']}」第 {v['version_no']} 版")
    finally:
        await pool.close()


# —— 生成（走真实接口，需要 pnpm dev 正在运行）——
def _wait(c: httpx.Client, job_id: str, label: str, timeout: int = 1200) -> dict:
    t0 = time.time()
    last = ""
    while time.time() - t0 < timeout:
        try:
            r = c.get(f"/api/jobs/{job_id}")
            j = r.json()
        except (httpx.HTTPError, ValueError):
            j = {}
        if "status" not in j:  # 偶发的 503（连接池断开连接）：下次再查
            time.sleep(3)
            continue
        lab = (j.get("progress") or {}).get("label") or ""
        if lab and lab != last:
            print(f"      {label}：{lab} {(j.get('progress') or {}).get('done', '')}/{(j.get('progress') or {}).get('total', '')}")
            last = lab
        if j["status"] in ("done", "failed", "cancelled"):
            if j["status"] != "done":
                raise RuntimeError(f"{label} 失败：{j.get('error')}")
            return j
        time.sleep(3)
    raise TimeoutError(label)


def _get(c: httpx.Client, path: str) -> dict:
    """读接口；偶发 503（连接池断开连接）时重试。"""
    for _ in range(5):
        r = c.get(path)
        if r.status_code == 200:
            return r.json()
        time.sleep(3)
    r.raise_for_status()
    return r.json()


def _find_draft(c: httpx.Client, idea: str) -> str | None:
    """断点续跑：找系统游客名下同一个想法、还没发布的故事。"""
    for st in _get(c, "/api/me/stories"):
        if not st["published"] and _get(c, f"/api/stories/{st['id']}")["story"]["idea"] == idea:
            return st["id"]
    return None


def _drain(c: httpx.Client, sid: str) -> None:
    for j in _get(c, f"/api/stories/{sid}/jobs/active"):
        _wait(c, j["id"], {"intent_characters": "设定和角色", "storyline": "故事线", "visual": "画面"}.get(j["system"], j["system"]))


def _order(stage: str) -> int:
    return ["idea", "characters", "characters_locked", "storyline", "storyline_confirmed", "rendered", "published"].index(stage)


async def _system_session() -> str:
    """示范账号没有密码、不能从登录页登录：直接在数据库里给它开一个 2 小时的会话（需要数据库权限），用完吊销。"""
    import hashlib
    import secrets

    conn = await _connect()
    try:
        await conn.execute("""insert into profiles (id, nickname, kind, is_system) values ($1, $2, 'system', true)
                              on conflict (id) do update set nickname = excluded.nickname, kind = 'system', is_system = true""",
                           OFFICIAL_ID, OFFICIAL_NAME)
        token = secrets.token_urlsafe(32)
        await conn.execute("""insert into auth_sessions (user_id, token_hash, user_agent, expires_at)
                              values ($1, $2, 'scripts/seed.py', now() + interval '2 hours')""",
                           OFFICIAL_ID, hashlib.sha256(token.encode()).hexdigest())
        return token
    finally:
        await conn.close()


async def _revoke(token: str) -> None:
    import hashlib

    conn = await _connect()
    try:
        await conn.execute("update auth_sessions set revoked_at = now() where token_hash = $1",
                           hashlib.sha256(token.encode()).hexdigest())
    finally:
        await conn.close()


def generate(base: str, only: list[str] | None, force: bool = False) -> None:
    token = asyncio.run(_system_session())
    c = httpx.Client(base_url=base, cookies={"inplay_session": token}, timeout=120)
    try:
        if c.get("/api/healthz").status_code != 200:
            sys.exit(f"✗ 连不上 {base}，请先运行 pnpm dev")
        _generate(c, only, force)
    finally:
        asyncio.run(_revoke(token))


def _generate(c: httpx.Client, only: list[str] | None, force: bool) -> None:
    for name, idea in DEMOS:
        if only and name not in only:
            continue
        if (SEED_DIR / f"{name}.json").exists() and not force:
            print(f"\n· {name}：db/seed/{name}.json 已存在，跳过（重新生成加 --force）")
            continue
        t0 = time.time()
        print(f"\n▶ {name}：{idea}")
        sid = _find_draft(c, idea)
        if sid:
            print(f"  继续上次没完成的故事 {sid}")
        else:
            r = c.post("/api/stories", json={"idea": idea}).json()
            sid = r["story"]["id"]
        _drain(c, sid)
        stage = _get(c, f"/api/stories/{sid}")["stage"]
        if _order(stage) < _order("characters"):  # 上次连设定和角色都没完成：删掉重来
            c.delete(f"/api/stories/{sid}")
            r = c.post("/api/stories", json={"idea": idea}).json()
            sid = r["story"]["id"]
            _drain(c, sid)
            stage = _get(c, f"/api/stories/{sid}")["stage"]

        if _order(stage) < _order("characters_locked"):
            if _order(stage) < _order("characters"):
                raise RuntimeError(f"设定和角色没有生成成功（/studio/{sid}）")
            for ch in _get(c, f"/api/stories/{sid}/graph")["characters"]:  # 头像失败的角色重画一次
                if not ch.get("avatar_url"):
                    _wait(c, c.post(f"/api/characters/{ch['id']}/avatar").json()["id"], f"重画头像 {ch['name']}")
            c.post(f"/api/stories/{sid}/characters/confirm")
            _drain(c, sid)
            stage = _get(c, f"/api/stories/{sid}")["stage"]

        if _order(stage) < _order("storyline_confirmed"):
            for attempt in range(3):
                rep = c.post(f"/api/stories/{sid}/graph/validate", json={"mode": "confirm"}).json()
                errors = [i for i in rep.get("issues", []) if i["severity"] == "error"]
                if not errors:
                    break
                empty = [i["target"] for i in errors if i["code"] == "empty_content" and i.get("target")]
                if any(i["code"] == "too_few_endings" for i in errors):
                    # 故事线任务中途失败（比如额度用完）：骨架都不完整，修不了，删掉草稿让下次从头生成
                    c.delete(f"/api/stories/{sid}")
                    raise RuntimeError(f"故事线没有生成完整（没有结局），已删除这份草稿，再运行一次本命令会从头生成：{errors}")
                if len(empty) != len(errors) or attempt == 2:
                    raise RuntimeError(f"故事线有结构问题，需要在工坊里手动处理（/studio/{sid}），处理完再运行一次本命令：{errors}")
                for nid in empty:
                    _wait(c, c.post(f"/api/nodes/{nid}/fill", json={}).json()["id"], "续写空节点")
            snap = _get(c, f"/api/stories/{sid}/graph")
            c.post(f"/api/stories/{sid}/storyline/confirm", json={"revision": snap["revision"]})
            _drain(c, sid)

        for _ in range(2):  # 补画失败或待重绘的画面
            r = c.post(f"/api/stories/{sid}/render").json()
            if not r.get("id"):
                break
            _wait(c, r["id"], "重绘画面")
        snap = _get(c, f"/api/stories/{sid}/graph")
        chk = c.post(f"/api/stories/{sid}/publish/check", json={"revision": snap["revision"]}).json()
        if not chk["ok"]:
            raise RuntimeError(f"发布前检查没有通过（/studio/{sid}）：{chk}")
        start = next(n for n in snap["graph"]["nodes"] if n.get("is_start"))
        v = c.post(f"/api/stories/{sid}/publish", json={
            "revision": snap["revision"], "cover_node_id": start["id"], "title": snap["brief"]["title"],
            "logline": snap["brief"]["logline"], "visibility": "public", "positions": []}).json()
        print(f"  ✓ 已发布 v{v['version_no']}，本次用时 {time.time() - t0:.0f} 秒；故事 id {sid}")
        asyncio.run(export(sid, name))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", nargs="?", default="import", choices=["import", "generate", "export"])
    ap.add_argument("args", nargs="*")
    ap.add_argument("--base", default="http://localhost:8000")
    ap.add_argument("--force", action="store_true", help="generate：已导出的示范故事也重新生成")
    a = ap.parse_args()
    if a.cmd == "import":
        print("导入示范故事")
        asyncio.run(import_all())
    elif a.cmd == "generate":
        generate(a.base, a.args or None, a.force)
    else:
        if len(a.args) != 2:
            sys.exit("用法：uv run python scripts/seed.py export <故事id> <名字>")
        asyncio.run(export(a.args[0], a.args[1]))


if __name__ == "__main__":
    main()
