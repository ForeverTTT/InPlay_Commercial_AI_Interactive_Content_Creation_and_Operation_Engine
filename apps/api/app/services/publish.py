"""PublishService（工程架构设计 8.4、12.3）。

1. 发布弹窗打开时 POST /publish/check：publish 模式校验 + 内容安全检查（结果缓存 5 分钟）。
2. POST /publish：事务里锁故事行 → revision 不一致则 409 → 重新校验 → 组装 PublishedGraph
   → 旧版本 is_current = false（先取消再插入，部分唯一索引不能延迟检查）→ 插新版本 → 更新 stories。
"""
from __future__ import annotations

from inplay_engine.contracts import (
    Issue,
    PublishedCharacter,
    PublishedEdge,
    PublishedGraph,
    PublishedNode,
    PublishedStory,
    StoryGraph,
)
from inplay_engine.tools import graph_rules

from ..adapters.sql_story_store import SqlStoryStore
from ..core.errors import AppError
from ..db.repos import graph as repo
from . import moderation


def _texts(graph: StoryGraph, brief, chars) -> list[str]:
    out = [brief.title, brief.logline] if brief else []
    out += [f"{c.name}：{c.bio}" for c in chars]
    for n in graph.nodes:
        out.append(f"{n.title}\n{n.narration or ''}\n" + "\n".join(l.text for l in n.lines))
    out += [e.label for e in graph.edges]
    return out


async def _load(pool, sid: str):
    store = SqlStoryStore(pool)
    graph = await repo.load(pool, sid)
    bible = await store.load_characters(sid)
    loaded = await store.load_brief(sid)
    return store, graph, bible, (loaded[1] if loaded else None)


async def check(pool, story, revision: int) -> dict:
    sid = str(story["id"])
    _, graph, bible, brief = await _load(pool, sid)
    if graph.revision != revision:
        raise AppError("revision_conflict", "故事已被修改，请刷新", {"revision": graph.revision})
    report = graph_rules.validate(graph, [c.id for c in bible.characters], "publish")
    mod = await moderation.check(pool, sid, revision, _texts(graph, brief, bible.characters))
    issues = [i.model_dump(mode="json") for i in report.issues]
    if not mod.ok:
        issues.append(Issue(code="moderation_blocked", severity="error", message="；".join(mod.reasons) or "内容未通过安全检查").model_dump(mode="json"))
    return {"ok": report.ok and mod.ok, "issues": issues, "moderation": {"ok": mod.ok, "reasons": mod.reasons},
            "revision": graph.revision}


def _fallback_positions(graph: StoryGraph) -> dict[str, tuple[float, float]]:
    """没有坐标、请求里也没给的节点：按拓扑层从左到右排开（和前端 dagre 的 LR 方向一致），
    层内按前驱的平均位置排序（减少交叉），每层垂直居中。"""
    from inplay_engine.systems.story.nodes.production import topo_layers

    preds: dict[str, list[str]] = {}
    for e in graph.edges:
        preds.setdefault(e.to_node, []).append(e.from_node)
    ypos: dict[str, float] = {}
    pos: dict[str, tuple[float, float]] = {}
    for x, layer in enumerate(topo_layers(graph)):
        def bary(nid: str) -> float:
            ys = [ypos[p] for p in preds.get(nid, []) if p in ypos]
            return sum(ys) / len(ys) if ys else 0.0
        ordered = sorted(layer, key=bary)
        for i, nid in enumerate(ordered):
            y = (i - (len(ordered) - 1) / 2) * 150.0
            ypos[nid] = y
            pos[nid] = (x * 300.0, y)
    return pos


async def publish(pool, story, req, public_origin: str, *, skip_moderation: bool = False) -> dict:
    sid = str(story["id"])
    store, graph, bible, brief = await _load(pool, sid)
    if graph.revision != req.revision:
        raise AppError("revision_conflict", "故事已被修改，请刷新", {"revision": graph.revision})
    char_ids = [c.id for c in bible.characters]
    report = graph_rules.validate(graph, char_ids, "publish")
    if skip_moderation:  # 只给示范故事导入用：生成时已经过了审核，导入不再依赖外网
        mod = moderation.ModerationResult(True, [])
    else:
        mod = moderation.cached(sid, req.revision) or await moderation.check(pool, sid, req.revision,
                                                                              _texts(graph, brief, bible.characters))
    errors = [i.model_dump(mode="json") for i in report.issues if i.severity == "error"]
    if not mod.ok:
        errors.append({"code": "moderation_blocked", "severity": "error", "target": None,
                       "message": "；".join(mod.reasons) or "内容未通过安全检查"})
    if errors:
        raise AppError("confirm_blocked", f"还有 {len(errors)} 处需要处理", {"issues": errors})
    by_id = {n.id: n for n in graph.nodes}
    cover = by_id.get(req.cover_node_id)
    if cover is None or not cover.image_url:
        raise AppError("validation_error", "请选择一张有画面的场景作为封面")
    # 标题和简介：发布弹窗里改的会同步回设定
    if brief and (req.title.strip() != brief.title or req.logline.strip() != brief.logline):
        brief.title, brief.logline = req.title.strip(), req.logline.strip()
        await store.save_brief(sid, brief, "user")
        graph = await repo.load(pool, sid)
    given = {p.node_id: (p.x, p.y) for p in req.positions}
    fallback = _fallback_positions(graph)
    start = next(n for n in graph.nodes if n.is_start)
    dr = graph_rules.depth_range(graph) or (4, 4)
    minutes = max(3, round((dr[0] + dr[1]) / 2 * 0.9 + 1))
    snapshot = PublishedGraph(
        story=PublishedStory(title=req.title.strip(), logline=req.logline.strip(), tone=brief.tone if brief else "",
                             genre=brief.genre if brief else "", tagline=brief.tagline_en if brief else "",
                             art_style=brief.art_style.description if brief else "",
                             palette=brief.art_style.palette if brief else []),
        characters=[PublishedCharacter(id=c.id, name=c.name, role=c.role, bio=c.bio, avatar_url=c.avatar_url)
                    for c in bible.characters],
        start_node=start.id,
        nodes=[PublishedNode(id=n.id, title=n.title, act_ref=n.act_ref, narration=n.narration or "", lines=n.lines,
                             character_ids=n.character_ids, image_url=n.image_url, is_ending=n.is_ending,
                             ending_type=n.ending_type,
                             pos={"x": n.pos.x, "y": n.pos.y} if n.pos else
                             dict(zip(("x", "y"), given.get(n.id) or fallback.get(n.id, (0.0, 0.0)))))
               for n in graph.nodes],
        edges=[PublishedEdge(id=e.id, **{"from": e.from_node}, to=e.to_node, label=e.label, sort_order=e.sort_order)
               for e in graph.edges],
    )
    checks = {"report": report.model_dump(mode="json"), "moderation": {"ok": mod.ok, "reasons": mod.reasons},
              "stats": {"depth_min": dr[0], "depth_max": dr[1], "minutes": minutes}}
    cover_asset = cover.image_url.rsplit("/", 1)[-1]
    async with pool.acquire() as conn:
        async with conn.transaction():
            rev = await conn.fetchval("select revision from stories where id = $1 for update", sid)
            if rev != graph.revision:
                raise AppError("revision_conflict", "故事已被修改，请刷新", {"revision": rev})
            # 草稿里没有坐标的节点：把发布快照用的坐标写回草稿，编辑视图和数据视图排版一致（坐标不影响 revision）
            missing = [n for n in graph.nodes if not n.pos]
            if missing:
                await conn.executemany("update nodes set pos_x = $2, pos_y = $3 where id = $1::uuid", [
                    (n.id, *(given.get(n.id) or fallback.get(n.id, (0.0, 0.0)))) for n in missing])
            await conn.execute("update story_versions set is_current = false where story_id = $1 and is_current", sid)
            row = await conn.fetchrow("""
              with nv as (
                insert into story_versions (story_id, version_no, graph_json, title, logline, cover_asset_id, cover_url,
                                            draft_revision, publish_checks, node_count, ending_count, is_current)
                select $1, coalesce((select max(version_no) from story_versions where story_id = $1), 0) + 1, $2, $3, $4,
                       $5, $6, $7, $8, $9, $10, true
                returning id, version_no, published_at),
              upd as (update stories set current_version_id = (select id from nv), visibility = $11, stage = 'published'
                      where id = $1)
              select * from nv""",
                sid, snapshot.model_dump(mode="json", by_alias=True), req.title.strip(), req.logline.strip(), cover_asset,
                cover.image_url, rev, checks, len(graph.nodes), sum(1 for n in graph.nodes if n.is_ending),
                req.visibility)
    # 发布成功页（首映）直接用：封面、片名、规模，不用再查一次版本列表
    return {"id": str(row["id"]), "version_no": row["version_no"], "published_at": row["published_at"].isoformat(),
            "share_url": f"{public_origin}/play/{sid}?src=link", "title": req.title.strip(), "cover_url": cover.image_url,
            "node_count": len(graph.nodes), "ending_count": sum(1 for n in graph.nodes if n.is_ending), "is_current": True}


async def versions(pool, story_id: str) -> list[dict]:
    rows = await pool.fetch("""select id, version_no, published_at, title, is_current, node_count, ending_count, cover_url
                               from story_versions where story_id = $1 order by version_no desc""", story_id)
    return [{"id": str(r["id"]), "version_no": r["version_no"], "published_at": r["published_at"].isoformat(),
             "title": r["title"], "is_current": r["is_current"], "node_count": r["node_count"],
             "ending_count": r["ending_count"], "cover_url": r["cover_url"]} for r in rows]
