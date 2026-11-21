"""草稿图的读写（GraphRepo）。

数据库往返很慢（每次约 270ms），所以：
- 读整张图只用一条 SQL；
- 修改草稿图用一条带 CTE 的语句同时完成"检查修订号 + 检查没有故事线任务在跑 + 写入 + revision+1"。
"""
from __future__ import annotations

import uuid

from inplay_engine.contracts import GraphEdge, GraphNode, StoryGraph

from ...core.errors import AppError, not_found
from ..models import EDGE_JSON, NODE_JSON, edge_from, node_from

LOAD_SQL = f"""
select s.revision, s.stage, s.characters_locked_at is not null as locked,
  coalesce((select json_agg({NODE_JSON} order by n.created_at, n.key) from nodes n where n.story_id = s.id), '[]') as nodes,
  coalesce((select json_agg({EDGE_JSON} order by e.sort_order, e.created_at) from edges e where e.story_id = s.id), '[]') as edges
from stories s where s.id = $1 and s.deleted_at is null
"""


async def load(conn, story_id: str) -> StoryGraph:
    row = await conn.fetchrow(LOAD_SQL, story_id)
    if row is None:
        raise not_found()
    return StoryGraph(story_id=str(story_id), revision=row["revision"],
                      nodes=[node_from(n) for n in row["nodes"]], edges=[edge_from(e) for e in row["edges"]])


# 用户编辑的守卫：修订号一致、没有故事线任务在排队或运行、故事没删除
GUARD = """guard as (
  update stories s set revision = s.revision + 1
  where s.id = $1 and s.revision = $2 and s.deleted_at is null
    and not exists (select 1 from generation_jobs j where j.story_id = $1 and j.system = 'storyline'
                    and j.status in ('queued', 'running'))
  returning s.revision)"""

# 系统写入（worker）：无条件 revision+1
BUMP = "guard as (update stories set revision = revision + 1 where id = $1 returning revision)"


async def explain_guard_failure(conn, story_id: str, revision: int) -> AppError:
    row = await conn.fetchrow("""
      select s.revision, s.deleted_at is not null as deleted,
        exists (select 1 from generation_jobs j where j.story_id = s.id and j.system = 'storyline'
                and j.status in ('queued', 'running')) as generating
      from stories s where s.id = $1""", story_id)
    if row is None or row["deleted"]:
        return not_found()
    if row["generating"]:
        return AppError("generation_in_progress", "故事线正在生成，成形后就可以编辑", {"revision": row["revision"]})
    return AppError("revision_conflict", "故事已被修改，请刷新", {"revision": row["revision"]})


async def guarded(conn, story_id: str, revision: int, sql_after_guard: str, *args):
    """执行 `with guard as (...), <sql_after_guard>`；守卫失败时抛出对应的错误。返回 fetchrow 结果。"""
    row = await conn.fetchrow(f"with {GUARD}, {sql_after_guard}", story_id, revision, *args)
    if row is None or row["revision"] is None:
        raise await explain_guard_failure(conn, story_id, revision)
    return row


NODE_COLS = ("id uuid, key text, title text, summary text, act_ref text, beat_ref text, narration text, lines jsonb, "
             "character_ids uuid[], mood text, choice_setup text, visual_brief jsonb, is_start boolean, "
             "is_ending boolean, ending_type ending_type, content_status content_status, image_status image_status, "
             "source item_source, pos_x real, pos_y real, point_ids uuid[], citations jsonb, interaction jsonb, "
             "is_gameover boolean, ending_reason text, ending_citation jsonb")
EDGE_COLS = ("id uuid, key text, from_node uuid, to_node uuid, label text, sort_order integer, source item_source, "
             "assessment jsonb, quote_ref jsonb, condition text")


def node_payload(n: GraphNode) -> dict:
    return {
        "id": n.id, "key": n.key, "title": n.title, "summary": n.summary, "act_ref": n.act_ref, "beat_ref": n.beat_ref,
        "narration": n.narration, "lines": [l.model_dump() for l in n.lines], "character_ids": n.character_ids,
        "mood": n.mood, "choice_setup": n.choice_setup,
        "visual_brief": n.visual_brief.model_dump() if n.visual_brief else None, "is_start": n.is_start,
        "is_ending": n.is_ending, "ending_type": n.ending_type, "content_status": n.content_status,
        "image_status": n.image_status, "source": n.source,
        "pos_x": n.pos.x if n.pos else None, "pos_y": n.pos.y if n.pos else None,
        "point_ids": n.point_ids, "citations": n.citations, "interaction": n.interaction, "is_gameover": n.is_gameover,
        "ending_reason": n.ending_reason, "ending_citation": n.ending_citation,
    }


def edge_payload(e: GraphEdge) -> dict:
    return {"id": e.id, "key": e.key, "from_node": e.from_node, "to_node": e.to_node, "label": e.label,
            "sort_order": e.sort_order, "source": e.source, "assessment": e.assessment, "quote_ref": e.quote_ref,
            "condition": e.condition}


def diff_sql(start_param: int) -> str:
    """把一组改动写进数据库的 CTE 片段：删除边、删除节点、插入节点、插入边、更新节点（结局标记）。"""
    p = start_param
    return f"""
  del_e as (delete from edges where story_id = $1 and id = any(${p}::uuid[]) and exists (select 1 from guard) returning id),
  del_n as (delete from nodes where story_id = $1 and id = any(${p + 1}::uuid[]) and exists (select 1 from guard) returning id),
  ins_n as (insert into nodes (id, story_id, key, title, summary, act_ref, beat_ref, narration, lines, character_ids, mood,
              choice_setup, visual_brief, is_start, is_ending, ending_type, content_status, image_status, source, pos_x, pos_y,
              point_ids, citations, interaction, is_gameover, ending_reason, ending_citation)
            select x.id, $1, x.key, x.title, x.summary, x.act_ref, x.beat_ref, x.narration, coalesce(x.lines, '[]'),
                   coalesce(x.character_ids, '{{}}'), x.mood, x.choice_setup, x.visual_brief, coalesce(x.is_start, false),
                   coalesce(x.is_ending, false), x.ending_type, coalesce(x.content_status, 'empty'),
                   coalesce(x.image_status, 'none'), coalesce(x.source, 'ai'), x.pos_x, x.pos_y,
                   coalesce(x.point_ids, '{{}}'), coalesce(x.citations, '[]'), x.interaction, coalesce(x.is_gameover, false),
                   x.ending_reason, x.ending_citation
            from jsonb_to_recordset(${p + 2}::jsonb) as x({NODE_COLS}) where exists (select 1 from guard) returning id),
  ins_e as (insert into edges (id, story_id, key, from_node, to_node, label, sort_order, source, assessment, quote_ref,
                              condition)
            select x.id, $1, x.key, x.from_node, x.to_node, x.label, coalesce(x.sort_order, 0), coalesce(x.source, 'ai'),
                   x.assessment, x.quote_ref, x.condition
            from jsonb_to_recordset(${p + 3}::jsonb) as x({EDGE_COLS})
            where exists (select 1 from guard)
            returning id),
  upd_n as (update nodes n set is_ending = x.is_ending, ending_type = x.ending_type
            from jsonb_to_recordset(${p + 4}::jsonb) as x(id uuid, is_ending boolean, ending_type ending_type)
            where n.id = x.id and n.story_id = $1 and exists (select 1 from guard) returning n.id)"""


def new_uuid() -> str:
    return str(uuid.uuid4())
