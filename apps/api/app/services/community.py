"""CommunityService（工程架构设计 8.3）。P0：最新、最热（总局数，只统计非作者的正式游玩），实时 SQL。

卡片里带类型、英文副标题、基调、第一幕标题、另一张场景剧照和前 4 位角色（首页精选和剧照条用），不用再拉整张剧情图。
旧版本发布时快照里还没有类型和英文副标题：退回到这个故事最新的设定。
"""
from __future__ import annotations

import asyncpg

from ..core.errors import not_found

CAST_MAX = 4

CARD_SQL = f"""
select s.id, v.title, v.logline, v.cover_url, v.ending_count, v.node_count, v.published_at,
  coalesce((v.publish_checks->'stats'->>'minutes')::int, 5) as minutes,
  p.nickname as author,
  coalesce(nullif(v.graph_json->'story'->>'genre', ''), b.brief->>'genre', '') as genre,
  coalesce(nullif(v.graph_json->'story'->>'tagline', ''), b.brief->>'tagline_en', '') as tagline,
  coalesce(nullif(v.graph_json->'story'->>'tone', ''), b.brief->>'tone', '') as tone,
  (select n->>'title' from jsonb_array_elements(v.graph_json->'nodes') n
     where n->>'id' = v.graph_json->>'start_node' limit 1) as start_title,
  coalesce((select jsonb_agg(jsonb_build_object('id', c->>'id', 'name', c->>'name', 'role', c->>'role', 'bio', c->>'bio',
                                               'avatar_url', c->>'avatar_url')
                             order by i)
            from jsonb_array_elements(v.graph_json->'characters') with ordinality as t(c, i) where i <= {CAST_MAX}),
           '[]'::jsonb) as cast_list,
  jsonb_array_length(coalesce(v.graph_json->'characters', '[]'::jsonb)) as cast_count,
  (select n->>'image_url' from jsonb_array_elements(v.graph_json->'nodes') n
     where coalesce(n->>'image_url', '') <> '' and n->>'image_url' <> coalesce(v.cover_url, '') limit 1) as still_url,
  (select count(*) from play_sessions ps
     where ps.story_id = s.id and not ps.is_author and ps.parent_session_id is null) as plays,
  (select avg((ps.status = 'completed')::int) from play_sessions ps
     where ps.story_id = s.id and not ps.is_author and ps.parent_session_id is null and ps.status <> 'playing') as completion_rate
from stories s join story_versions v on v.id = s.current_version_id join profiles p on p.id = s.owner_id
left join lateral (select brief from story_briefs where story_id = s.id order by version desc limit 1) b on true
where s.deleted_at is null and s.visibility = 'public'
"""


def _card(r) -> dict:
    return {"id": str(r["id"]), "title": r["title"], "logline": r["logline"], "cover_url": r["cover_url"],
            "plays": r["plays"], "completion_rate": float(r["completion_rate"]) if r["completion_rate"] is not None else None,
            "minutes": r["minutes"], "endings": r["ending_count"], "nodes": r["node_count"], "author": r["author"],
            "published_at": r["published_at"].isoformat(), "genre": r["genre"], "tagline": r["tagline"],
            "tone": r["tone"], "start_title": r["start_title"], "cast": list(r["cast_list"] or []),
            "cast_count": r["cast_count"], "still_url": r["still_url"]}


async def list_stories(pool: asyncpg.Pool, sort: str, cursor: int, limit: int) -> dict:
    order = "plays desc, v.published_at desc" if sort == "hot" else "v.published_at desc"
    rows = await pool.fetch(f"{CARD_SQL} order by {order} offset $1 limit $2", cursor, limit + 1)
    items = [_card(r) for r in rows[:limit]]
    return {"items": items, "next_cursor": cursor + limit if len(rows) > limit else None}


async def get(pool: asyncpg.Pool, story_id: str) -> dict:
    try:
        row = await pool.fetchrow(CARD_SQL.replace("s.visibility = 'public'", "s.visibility <> 'delisted'") + " and s.id = $1::uuid",
                                  story_id)
    except (asyncpg.DataError, ValueError):
        row = None
    if row is None:
        raise not_found("这个故事已经下架，或者不存在")
    return _card(row)
