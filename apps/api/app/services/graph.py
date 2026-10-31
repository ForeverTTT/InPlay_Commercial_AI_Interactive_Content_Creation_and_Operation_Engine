"""GraphService（工程架构设计 8.4、17.2）。

所有写操作：检查没有 storyline 任务在跑 → 检查 revision → 写 → 标记 dirty → revision+1（一条语句完成）。
- 设新起点要先取消旧起点（部分唯一索引不能延迟检查）。
- 加边前在数据库最新的图上检查环、重复边、自环、结局出边。
- 拖动节点不增加 revision、也不检查冲突。
- 会让节点变成待重绘的修改：场景描述、出场角色发生变化（画面描述由续写产生）。
"""
from __future__ import annotations

import uuid

import asyncpg
from inplay_engine.contracts import Limits, stage_at_least
from inplay_engine.tools import graph_rules

from ..core.errors import AppError
from ..db.models import EDGE_JSON, NODE_JSON, edge_from, node_from
from ..db.repos import graph as repo
from . import jobs, stories


def _assert_editable(story) -> None:
    if story["characters_locked_at"] is None or not stage_at_least(story["stage"], "storyline"):
        raise AppError("stage_not_allowed", "故事线成形后才能编辑地图")


async def _char_ids(pool, story_id) -> set[str]:
    return {str(r["id"]) for r in await pool.fetch("select id from characters where story_id = $1", story_id)}


async def add_node(pool: asyncpg.Pool, story, data) -> dict:
    _assert_editable(story)
    sid = str(story["id"])
    nid = str(uuid.uuid4())
    row = await repo.guarded(pool, sid, data.revision, f"""
      ins as (insert into nodes (id, story_id, key, title, is_ending, ending_type, source, pos_x, pos_y)
              select $3, $1, $4, $5, $6, $7, 'user', $8, $9 where exists (select 1 from guard) returning *)
      select (select revision from guard) as revision, (select {NODE_JSON} from ins n) as node""",
        nid, f"u{nid[:6]}", data.title.strip(), data.is_ending,
        (data.ending_type or "neutral") if data.is_ending else None,
        data.pos.x if data.pos else None, data.pos.y if data.pos else None)
    return {"node": node_from(row["node"]).model_dump(mode="json"), "revision": row["revision"]}


async def update_node(pool: asyncpg.Pool, story, nid: str, patch) -> dict:
    _assert_editable(story)
    sid = str(story["id"])
    fields = patch.model_dump(exclude_unset=True)
    fields.pop("revision", None)
    if "lines" in fields or "character_ids" in fields:
        chars = await _char_ids(pool, sid)
        if any(l.speaker is not None and l.speaker not in chars for l in (patch.lines or [])):
            raise AppError("graph_rule_violation", "对白的说话人只能是已锁定的角色或旁白")
        if any(c not in chars for c in (patch.character_ids or [])):
            raise AppError("graph_rule_violation", "出场角色只能是已锁定的角色")
    if fields.get("is_ending"):
        has_out = await pool.fetchval("select exists (select 1 from edges where from_node = $1)", nid)
        if has_out:
            raise AppError("graph_rule_violation", "这个节点还有选项，先删掉选项才能设为结局")
    sets, args = [], []

    def put(sql: str, value) -> None:
        args.append(value)
        sets.append(sql.replace("?", f"${len(args) + 3}"))

    if "title" in fields:
        put("title = ?", patch.title.strip())
    if "narration" in fields:
        put("narration = ?", patch.narration)
    if "lines" in fields:
        put("lines = ?::jsonb", [l.model_dump() for l in patch.lines or []])
    if "character_ids" in fields:
        put("character_ids = ?::uuid[]", patch.character_ids or [])
    if "is_ending" in fields:
        put("is_ending = ?", bool(patch.is_ending))
        put("ending_type = ?::ending_type", (patch.ending_type or "neutral") if patch.is_ending else None)
    elif "ending_type" in fields:
        put("ending_type = case when n.is_ending then ?::ending_type else null end", patch.ending_type)
    if "narration" in fields or "lines" in fields:
        # 作者手写了内容：算作写好；场景描述被清空的情况在下面改回 empty
        sets.append("content_status = 'ready'")
    if "narration" in fields or "character_ids" in fields:
        sets.append("image_status = case when n.image_status = 'rendering' then n.image_status else 'dirty' end")
    is_start = fields.get("is_start")
    if not sets and is_start is None:
        raise AppError("validation_error", "没有要修改的内容")
    # 设新起点：先在同一事务里取消旧起点
    async with pool.acquire() as conn:
        async with conn.transaction():
            if is_start:
                await conn.execute("update nodes set is_start = false where story_id = $1 and is_start and id <> $2",
                                   sid, nid)
                sets.append("is_start = true")
            elif is_start is False:
                sets.append("is_start = false")
            set_sql = ", ".join(sets)
            row = await repo.guarded(conn, sid, patch.revision, f"""
              upd as (update nodes n set {set_sql} where n.id = $3 and n.story_id = $1 and exists (select 1 from guard)
                      returning n.*)
              select (select revision from guard) as revision, (select {NODE_JSON} from upd n) as node""", nid, *args)
    if row["node"] is None:
        raise AppError("not_found", "找不到这个节点")
    node = node_from(row["node"])
    if ("narration" in fields or "lines" in fields) and not (node.narration or "").strip():
        await pool.execute("update nodes set content_status = 'empty' where id = $1", nid)
        node.content_status = "empty"
    return {"node": node.model_dump(mode="json"), "revision": row["revision"]}


async def delete_node(pool: asyncpg.Pool, story, nid: str, revision: int) -> dict:
    """删除节点会级联删除相连的边。"""
    _assert_editable(story)
    row = await repo.guarded(pool, str(story["id"]), revision, """
      del as (delete from nodes where id = $3 and story_id = $1 and exists (select 1 from guard) returning id)
      select (select revision from guard) as revision""", nid)
    return {"revision": row["revision"]}


def _check_edge(graph, from_node: str, to_node: str, *, ignore_edge: str | None = None) -> None:
    nodes = {n.id: n for n in graph.nodes}
    if from_node not in nodes or to_node not in nodes:
        raise AppError("not_found", "找不到要连接的节点")
    if from_node == to_node:
        raise AppError("graph_rule_violation", "选项不能指回自己", {"issues": [{"code": "self_loop"}]})
    if nodes[from_node].is_ending:
        raise AppError("graph_rule_violation", f"结局「{nodes[from_node].title}」不能再有选项",
                       {"issues": [{"code": "ending_has_out_edges"}]})
    edges = [e for e in graph.edges if e.id != ignore_edge]
    if any(e.from_node == from_node and e.to_node == to_node for e in edges):
        raise AppError("graph_rule_violation", "这两个节点之间已经有一个选项了", {"issues": [{"code": "duplicate_edge"}]})
    if sum(1 for e in edges if e.from_node == from_node) >= Limits.OUT_DEGREE_MAX and ignore_edge is None:
        raise AppError("graph_rule_violation", f"一个节点最多 {Limits.OUT_DEGREE_MAX} 个选项",
                       {"issues": [{"code": "out_degree_high"}]})
    g = graph.model_copy(update={"edges": edges})
    if graph_rules.would_create_cycle(g, from_node, to_node):
        raise AppError("graph_rule_violation", "这个选项会让故事绕回去，形成循环", {"issues": [{"code": "cycle"}]})


async def add_edge(pool: asyncpg.Pool, story, data) -> dict:
    _assert_editable(story)
    sid = str(story["id"])
    graph = await repo.load(pool, sid)
    if graph.revision != data.revision:
        raise AppError("revision_conflict", "故事已被修改，请刷新", {"revision": graph.revision})
    _check_edge(graph, data.from_node, data.to_node)
    eid = str(uuid.uuid4())
    order = sum(1 for e in graph.edges if e.from_node == data.from_node)
    row = await repo.guarded(pool, sid, data.revision, f"""
      ins as (insert into edges (id, story_id, key, from_node, to_node, label, sort_order, source)
              select $3, $1, $4, $5, $6, $7, $8, 'user' where exists (select 1 from guard) returning *)
      select (select revision from guard) as revision, (select {EDGE_JSON} from ins e) as edge""",
        eid, f"u{eid[:6]}", data.from_node, data.to_node, data.label.strip(), order)
    return {"edge": edge_from(row["edge"]).model_dump(mode="json"), "revision": row["revision"]}


async def update_edge(pool: asyncpg.Pool, story, eid: str, patch) -> dict:
    _assert_editable(story)
    sid = str(story["id"])
    sets, args = [], []
    if patch.to_node is not None:
        graph = await repo.load(pool, sid)
        if graph.revision != patch.revision:
            raise AppError("revision_conflict", "故事已被修改，请刷新", {"revision": graph.revision})
        cur = next((e for e in graph.edges if e.id == eid), None)
        if cur is None:
            raise AppError("not_found", "找不到这个选项")
        _check_edge(graph, cur.from_node, patch.to_node, ignore_edge=eid)
        args.append(patch.to_node)
        sets.append(f"to_node = ${len(args) + 3}")
    if patch.label is not None:
        args.append(patch.label.strip())
        sets.append(f"label = ${len(args) + 3}")
    if patch.sort_order is not None:
        args.append(patch.sort_order)
        sets.append(f"sort_order = ${len(args) + 3}")
    if not sets:
        raise AppError("validation_error", "没有要修改的内容")
    row = await repo.guarded(pool, sid, patch.revision, f"""
      upd as (update edges set {', '.join(sets)} where id = $3 and story_id = $1 and exists (select 1 from guard) returning *)
      select (select revision from guard) as revision, (select {EDGE_JSON} from upd e) as edge""", eid, *args)
    if row["edge"] is None:
        raise AppError("not_found", "找不到这个选项")
    return {"edge": edge_from(row["edge"]).model_dump(mode="json"), "revision": row["revision"]}


async def delete_edge(pool: asyncpg.Pool, story, eid: str, revision: int) -> dict:
    _assert_editable(story)
    row = await repo.guarded(pool, str(story["id"]), revision, """
      del as (delete from edges where id = $3 and story_id = $1 and exists (select 1 from guard) returning id)
      select (select revision from guard) as revision""", eid)
    return {"revision": row["revision"]}


async def save_positions(pool: asyncpg.Pool, story, positions) -> None:
    """拖动节点：不检查、不增加 revision，最后写入的位置生效。"""
    if not positions:
        return
    await pool.execute("""
      update nodes n set pos_x = v.x, pos_y = v.y
      from unnest($2::uuid[], $3::real[], $4::real[]) as v(id, x, y)
      where n.id = v.id and n.story_id = $1""", str(story["id"]), [p.node_id for p in positions],
        [p.x for p in positions], [p.y for p in positions])


async def validate(pool: asyncpg.Pool, story, mode: str) -> dict:
    sid = str(story["id"])
    graph = await repo.load(pool, sid)
    gs = await stories.load_settings(pool, sid)
    return graph_rules.validate(graph, await _char_ids(pool, sid), mode, settings=gs).model_dump(mode="json")


async def fill(pool, arq, story, nid: str, instruction: str | None, player_id: str) -> dict:
    _assert_editable(story)
    sid = str(story["id"])
    busy = await pool.fetchval("""select exists (select 1 from generation_jobs where story_id = $1 and system = 'storyline'
                                  and status in ('queued', 'running'))""", sid)
    if busy:
        raise AppError("generation_in_progress", "故事线正在生成，成形后就可以续写")
    return await jobs.enqueue(pool, arq, sid, "fill_node", target_id=nid,
                              params={"node_id": nid, "instruction": instruction}, created_by=player_id)


async def regenerate(pool, arq, story, player_id: str) -> dict:
    if story["characters_locked_at"] is None:
        raise AppError("stage_not_allowed", "请先确认角色")
    return await jobs.enqueue(pool, arq, str(story["id"]), "storyline", created_by=player_id)


async def confirm(pool, arq, story, revision: int, player_id: str) -> dict:
    """没有结构错误、并且每个节点的内容都写好才能确认；之后自动投递 visual 任务。"""
    _assert_editable(story)
    sid = str(story["id"])
    graph = await repo.load(pool, sid)
    if graph.revision != revision:
        raise AppError("revision_conflict", "故事已被修改，请刷新", {"revision": graph.revision})
    report = graph_rules.validate(graph, await _char_ids(pool, sid), "confirm", settings=await stories.load_settings(pool, sid))
    if not report.ok:
        errs = [i.model_dump(mode="json") for i in report.issues if i.severity == "error"]
        raise AppError("confirm_blocked", f"还有 {len(errs)} 处需要处理", {"issues": errs})
    await pool.execute("""update stories set stage = 'storyline_confirmed'
                          where id = $1 and stage in ('storyline')""", sid)
    job = await render_dirty(pool, arq, story, player_id)
    return {"story": await stories.detail(pool, sid), "job": job}


async def render_dirty(pool, arq, story, player_id: str) -> dict | None:
    sid = str(story["id"])
    n = await pool.fetchval("""select count(*) from nodes where story_id = $1 and content_status = 'ready'
                               and image_status in ('dirty', 'failed', 'none')""", sid)
    if not n:
        return None
    return await jobs.enqueue(pool, arq, sid, "visual", created_by=player_id)


async def render_node(pool, arq, story, nid: str, player_id: str) -> dict:
    sid = str(story["id"])
    ok = await pool.fetchval("select content_status = 'ready' from nodes where id = $1", nid)
    if not ok:
        raise AppError("stage_not_allowed", "这一段的内容还没写好，写好后才能画")
    return await jobs.enqueue(pool, arq, sid, "render_node", target_id=nid, params={"node_id": nid},
                              created_by=player_id)
