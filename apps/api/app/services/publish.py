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


async def knowledge_snapshot(pool, graph: StoryGraph, story_id: str) -> tuple[dict | None, dict, dict]:
    """快照里的知识库部分（ToB 技术设计 8.1）：只存被引用段落的原文，用短编号（p1 / s1），不暴露知识库内部 id。
    返回 (knowledge, 节点字段, 出边字段)；没有用到知识库时 knowledge 为 None。"""
    pids = list(dict.fromkeys([p for n in graph.nodes for p in n.point_ids] +
                              [(e.assessment or {}).get("point_id") for e in graph.edges if (e.assessment or {}).get("point_id")]))
    cids: list[str] = []
    for n in graph.nodes:
        cids += [c["chunk_id"] for c in n.citations if c.get("chunk_id")]
        if n.ending_citation and n.ending_citation.get("chunk_id"):
            cids.append(n.ending_citation["chunk_id"])
    for e in graph.edges:
        for c in ((e.assessment or {}).get("chunk_id"), (e.quote_ref or {}).get("chunk_id")):
            if c:
                cids.append(c)
    cids = list(dict.fromkeys(cids))
    if not pids and not cids:
        return None, {}, {}
    # 知识点编号（如 04·02）和知识库页一致：分类按 sort、name 排第几个（未分类排最后），分类内按创建时间排第几个
    prow = await pool.fetch("""
      with kbs as (select distinct kb_id from kb_points where id = any($1::uuid[])),
      cats as (select c.id, c.kb_id, c.name, row_number() over (partition by c.kb_id order by c.sort, c.name) as ci
               from kb_categories c where c.kb_id in (select kb_id from kbs)),
      ncat as (select kb_id, count(*) as n from cats group by kb_id),
      pts as (select p.*, row_number() over (partition by p.kb_id, p.category_id order by p.created_at, p.id) as pi
              from kb_points p where p.kb_id in (select kb_id from kbs))
      select p.id, p.title, p.summary, p.must_rule, coalesce(c.name, '') as category,
             coalesce(c.ci, coalesce(n.n, 0) + 1) as ci, p.pi
      from pts p left join cats c on c.id = p.category_id left join ncat n on n.kb_id = p.kb_id
      where p.id = any($1::uuid[])""", pids)
    crow = await pool.fetch("""select c.id, c.text, c.line_start, c.line_end, c.char_start, s.heading_path, d.title as doc,
                                 k.name as kb from kb_chunks c join kb_sections s on s.id = c.section_id
                               join kb_documents d on d.id = s.doc_id join knowledge_bases k on k.id = d.kb_id
                               where c.id = any($1::uuid[])""", cids)
    pref = {str(r["id"]): f"p{i}" for i, r in enumerate(prow, 1)}
    cref = {str(r["id"]): f"s{i}" for i, r in enumerate(crow, 1)}
    cstart = {str(r["id"]): r["char_start"] for r in crow}
    domain = await pool.fetchval("""select string_agg(distinct coalesce(nullif(k.domain, ''), k.name), '、')
                                    from story_kbs sk join knowledge_bases k on k.id = sk.kb_id where sk.story_id = $1""",
                                 story_id) or ""
    knowledge = {
        "domain": domain,
        "points": {pref[str(r["id"])]: {"title": r["title"], "category": r["category"], "must_rule": r["must_rule"],
                                        "summary": r["summary"], "no": f"{r['ci']:02d}·{r['pi']:02d}"}
                   for r in prow},
        "sources": {cref[str(r["id"])]: {"kb": r["kb"], "doc": r["doc"], "path": r["heading_path"],
                                          "lines": [r["line_start"], r["line_end"]], "text": r["text"]} for r in crow},
    }

    def cite(c: dict | None) -> dict | None:
        if not c or c.get("chunk_id") not in cref:
            return None
        base = cstart[c["chunk_id"]]
        span = [c["span"][0] - base, c["span"][1] - base] if c.get("span") else None  # 快照里是段落内的位置
        return {"source": cref[c["chunk_id"]], "quote": c.get("quote", ""), "span": span}

    node_fields = {n.id: {"points": [pref[p] for p in n.point_ids if p in pref],
                          "citations": [x for x in (cite(c) for c in n.citations) if x],
                          "interaction": n.interaction, "is_gameover": n.is_gameover,
                          "ending_reason": n.ending_reason, "ending_citation": cite(n.ending_citation)}
                   for n in graph.nodes}
    edge_fields = {}
    for e in graph.edges:
        a = e.assessment or {}
        edge_fields[e.id] = {
            "assessment": {"verdict": a["verdict"], "point": pref.get(a.get("point_id") or ""),
                           "rationale": a.get("rationale") or "", "source": cref.get(a.get("chunk_id") or "")}
            if a.get("verdict") else None,
            "quote_source": cite(e.quote_ref), "condition": e.condition}
    return knowledge, node_fields, edge_fields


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
    knowledge, kn_nodes, kn_edges = await knowledge_snapshot(pool, graph, sid)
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
                             dict(zip(("x", "y"), given.get(n.id) or fallback.get(n.id, (0.0, 0.0)))),
                             **kn_nodes.get(n.id, {}))
               for n in graph.nodes],
        edges=[PublishedEdge(id=e.id, **{"from": e.from_node}, to=e.to_node, label=e.label, sort_order=e.sort_order,
                             **kn_edges.get(e.id, {}))
               for e in graph.edges],
        knowledge=knowledge,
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
                cover.image_url, rev, checks, len(graph.nodes), sum(1 for n in graph.nodes if n.is_ending and not n.is_gameover),
                req.visibility)
    # 发布成功页（首映）直接用：封面、片名、规模，不用再查一次版本列表
    return {"id": str(row["id"]), "version_no": row["version_no"], "published_at": row["published_at"].isoformat(),
            "share_url": f"{public_origin}/play/{sid}?src=link", "title": req.title.strip(), "cover_url": cover.image_url,
            "node_count": len(graph.nodes), "ending_count": sum(1 for n in graph.nodes if n.is_ending and not n.is_gameover),
            "is_current": True}


async def versions(pool, story_id: str) -> list[dict]:
    rows = await pool.fetch("""select id, version_no, published_at, title, is_current, node_count, ending_count, cover_url
                               from story_versions where story_id = $1 order by version_no desc""", story_id)
    return [{"id": str(r["id"]), "version_no": r["version_no"], "published_at": r["published_at"].isoformat(),
             "title": r["title"], "is_current": r["is_current"], "node_count": r["node_count"],
             "ending_count": r["ending_count"], "cover_url": r["cover_url"]} for r in rows]
