"""StoryService（工程架构设计 8.4）：创建、详情、草稿快照、修改设定、软删除。"""
from __future__ import annotations

import asyncpg
from inplay_engine.contracts import StoryBrief, StoryGraph
from inplay_engine.tools import graph_rules

from ..adapters.sql_story_store import SqlStoryStore
from ..core.errors import AppError, not_found
from ..db.models import CHAR_JSON, EDGE_JSON, NODE_JSON, character_from, edge_from, node_from
from . import jobs

DETAIL_SQL = f"""
select s.id, s.idea, s.title, s.logline, s.stage, s.revision, s.characters_locked_at is not null as characters_locked,
  s.visibility, s.last_step, s.created_at, s.updated_at,
  (select b.brief from story_briefs b where b.story_id = s.id order by b.version desc limit 1) as brief,
  (select json_build_object('id', v.id, 'version_no', v.version_no, 'published_at', v.published_at,
          'draft_revision', v.draft_revision, 'cover_url', v.cover_url)
     from story_versions v where v.id = s.current_version_id) as current_version,
  coalesce((select json_agg({jobs.JOB_JSON} order by j.created_at) from generation_jobs j
            where j.story_id = s.id and j.status in ('queued', 'running')), '[]') as active_jobs
  {{extra}}
from stories s where s.id = $1 and s.deleted_at is null
"""

SNAPSHOT_EXTRA = f""",
  coalesce((select json_agg({CHAR_JSON} order by c.sort_order, c.created_at) from characters c where c.story_id = s.id), '[]') as chars,
  coalesce((select json_agg({NODE_JSON} order by n.created_at, n.key) from nodes n where n.story_id = s.id), '[]') as nodes,
  coalesce((select json_agg({EDGE_JSON} order by e.sort_order, e.created_at) from edges e where e.story_id = s.id), '[]') as edges"""


def _detail(row) -> dict:
    cv = row["current_version"]
    return {
        "story": {"id": str(row["id"]), "idea": row["idea"], "title": row["title"], "logline": row["logline"],
                  "created_at": row["created_at"].isoformat(), "updated_at": row["updated_at"].isoformat()},
        "brief": row["brief"],
        "stage": row["stage"],
        "revision": row["revision"],
        "characters_locked": row["characters_locked"],
        "current_version": cv,
        "visibility": row["visibility"],
        "last_step": row["last_step"],
        "has_unpublished_changes": bool(cv and cv["draft_revision"] != row["revision"]),
        "active_jobs": row["active_jobs"],
    }


async def create(pool: asyncpg.Pool, arq, player_id: str, idea: str) -> dict:
    idea = idea.strip()
    sid = await pool.fetchval("""
      with s as (insert into stories (owner_id, idea) values ($1, $2) returning id),
      m as (insert into story_messages (story_id, role, kind, content) select id, 'user', 'idea', $2 from s)
      select id from s""", player_id, idea)
    job = await jobs.enqueue(pool, arq, str(sid), "intent_characters", created_by=player_id)
    return {"story": {"id": str(sid), "idea": idea}, "job": job}


async def detail(pool: asyncpg.Pool, story_id: str) -> dict:
    row = await pool.fetchrow(DETAIL_SQL.replace("{extra}", ""), story_id)
    if row is None:
        raise not_found()
    return _detail(row)


async def snapshot(pool: asyncpg.Pool, story_id: str) -> dict:
    """草稿快照：设定、角色、节点、边、校验结果（GET /stories/{id}/graph，试玩也用它）。"""
    row = await pool.fetchrow(DETAIL_SQL.replace("{extra}", SNAPSHOT_EXTRA), story_id)
    if row is None:
        raise not_found()
    d = _detail(row)
    chars = [character_from(c) for c in row["chars"]]
    graph = StoryGraph(story_id=str(story_id), revision=row["revision"], nodes=[node_from(n) for n in row["nodes"]],
                       edges=[edge_from(e) for e in row["edges"]])
    report = graph_rules.validate(graph, [c.id for c in chars], "full") if graph.nodes else None
    d["characters"] = [c.model_dump(mode="json") for c in chars]
    d["graph"] = graph.model_dump(mode="json")
    d["report"] = report.model_dump(mode="json") if report else {"ok": True, "issues": []}
    return d


async def update(pool: asyncpg.Pool, story, patch) -> dict:
    """标题和简介随时可改；基调和画风在角色锁定后拒绝修改。设定改动写成新版本的 StoryBrief 并同步 title/logline。"""
    sid = str(story["id"])
    locked = story["characters_locked_at"] is not None
    if locked and (patch.tone is not None or patch.art_style is not None):
        raise AppError("characters_locked", "角色确认后，基调和画风就不能再改了")
    if patch.visibility is not None and story["current_version_id"] is None and patch.visibility != "public":
        raise AppError("stage_not_allowed", "发布之后才能修改可见性")
    if any(v is not None for v in (patch.title, patch.logline, patch.tone, patch.art_style)):
        store = SqlStoryStore(pool)
        loaded = await store.load_brief(sid)
        if loaded is None:
            raise AppError("stage_not_allowed", "故事设定还在生成中")
        brief: StoryBrief = loaded[1]
        if patch.title is not None:
            brief.title = patch.title.strip()
        if patch.logline is not None:
            brief.logline = patch.logline.strip()
        if patch.tone is not None:
            brief.tone = patch.tone.strip()
        if patch.art_style is not None:
            brief.art_style.description = patch.art_style.strip()
        await store.save_brief(sid, brief, "user")
    sets, args = [], []
    if patch.visibility is not None:
        args.append(patch.visibility)
        sets.append(f"visibility = ${len(args) + 1}")
    if patch.last_step is not None:
        args.append(patch.last_step)
        sets.append(f"last_step = ${len(args) + 1}")
    if sets:
        await pool.execute(f"update stories set {', '.join(sets)} where id = $1", sid, *args)
    return await detail(pool, sid)


async def delete(pool: asyncpg.Pool, story_id: str) -> None:
    """软删除 + 下架 + 取消排队中和运行中的任务。"""
    await pool.execute("""
      with c as (update generation_jobs set status = 'cancelled', finished_at = now()
                 where story_id = $1 and status in ('queued', 'running'))
      update stories set deleted_at = now(), visibility = 'delisted' where id = $1""", story_id)


async def list_mine(pool: asyncpg.Pool, player_id: str) -> list[dict]:
    rows = await pool.fetch("""
      select s.id, s.title, s.idea, s.stage, s.visibility, s.updated_at, s.revision, v.draft_revision, v.cover_url,
        (select count(*) from play_sessions p where p.story_id = s.id and not p.is_author and p.parent_session_id is null) as plays,
        (select avg((p.status = 'completed')::int) from play_sessions p
           where p.story_id = s.id and not p.is_author and p.parent_session_id is null and p.status <> 'playing') as completion_rate,
        (select a.id from assets a join nodes n on n.image_asset_id = a.id where n.story_id = s.id and n.is_start limit 1) as start_image,
        (select a.id from assets a join characters c on c.avatar_asset_id = a.id where c.story_id = s.id
           order by c.sort_order limit 1) as first_avatar
      from stories s left join story_versions v on v.id = s.current_version_id
      where s.owner_id = $1 and s.deleted_at is null
      order by s.updated_at desc""", player_id)
    out = []
    for r in rows:
        cover = r["cover_url"] or (f"/api/assets/{r['start_image']}" if r["start_image"] else
                                   (f"/api/assets/{r['first_avatar']}" if r["first_avatar"] else None))
        out.append({"id": str(r["id"]), "title": r["title"] or r["idea"][:12], "stage": r["stage"],
                    "visibility": r["visibility"], "cover_url": cover, "plays": r["plays"],
                    "completion_rate": float(r["completion_rate"]) if r["completion_rate"] is not None else None,
                    "has_unpublished_changes": r["draft_revision"] is not None and r["draft_revision"] != r["revision"],
                    "published": r["draft_revision"] is not None, "updated_at": r["updated_at"].isoformat()})
    return out
