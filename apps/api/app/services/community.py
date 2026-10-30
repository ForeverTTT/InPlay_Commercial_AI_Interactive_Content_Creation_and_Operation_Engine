"""CommunityService（工程架构设计 8.3）。P0：最新、最热（总局数，只统计非作者的正式游玩），实时 SQL。"""
from __future__ import annotations

import asyncpg

from ..core.errors import not_found

CARD_SQL = """
select s.id, v.title, v.logline, v.cover_url, v.ending_count, v.node_count, v.published_at,
  coalesce((v.publish_checks->'stats'->>'minutes')::int, 5) as minutes,
  p.nickname as author,
  (select count(*) from play_sessions ps where ps.story_id = s.id and not ps.is_author) as plays,
  (select avg((ps.status = 'completed')::int) from play_sessions ps
     where ps.story_id = s.id and not ps.is_author and ps.status <> 'playing') as completion_rate
from stories s join story_versions v on v.id = s.current_version_id join profiles p on p.id = s.owner_id
where s.deleted_at is null and s.visibility = 'public'
"""


def _card(r) -> dict:
    return {"id": str(r["id"]), "title": r["title"], "logline": r["logline"], "cover_url": r["cover_url"],
            "plays": r["plays"], "completion_rate": float(r["completion_rate"]) if r["completion_rate"] is not None else None,
            "minutes": r["minutes"], "endings": r["ending_count"], "nodes": r["node_count"], "author": r["author"],
            "published_at": r["published_at"].isoformat()}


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
