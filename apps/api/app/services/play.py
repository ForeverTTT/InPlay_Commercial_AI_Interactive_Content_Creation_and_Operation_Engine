"""PlayService（工程架构设计 8.4、12.4、17.5）。

- 正式游玩永远播放当前发布版本；下架、删除、未发布 → 404。
- 埋点：校验 player_id 和会话一致 → 丢掉 node_id / edge_id 不在这个版本快照里的事件 → insert on conflict do nothing
  → 按 seq 顺序更新会话（last_event_at、last_node、path、nodes_visited；ending_reach → completed）。
- heartbeat 不入库，只更新 last_event_at；已经判为流失的会话又收到事件 → 改回 playing。
- 回退局（结局页"回到上一个分岔点"）：带 parent_session_id + branch_node_id 开新的一局，路线从原来那局截到分岔点。
  回退局只算玩家自己的进度，作者看板和社区热度都不统计。
- 结局占比（结局页"你和 N% 的玩家"）和已解锁结局都是只读查询。
"""
from __future__ import annotations

import time
from datetime import datetime

import asyncpg

from ..core.errors import AppError, not_found
from ..core.identity import parse_player_id

_GRAPH_CACHE: dict[str, tuple[set[str], set[str], set[str]]] = {}  # version_id → (node ids, edge ids, ending ids)


async def playable(pool: asyncpg.Pool, story_id: str, player_id: str) -> dict:
    try:
        row = await pool.fetchrow("""
          select s.id, s.owner_id, s.visibility, v.id as version_id, v.version_no, v.graph_json, v.publish_checks
          from stories s join story_versions v on v.id = s.current_version_id
          where s.id = $1::uuid and s.deleted_at is null and s.visibility <> 'delisted'""", story_id)
    except (asyncpg.DataError, ValueError):
        row = None
    if row is None:
        raise not_found("这个故事已经下架，或者不存在")
    stats = (row["publish_checks"] or {}).get("stats", {})
    return {"story_id": str(row["id"]), "version_id": str(row["version_id"]), "version_no": row["version_no"],
            "graph": row["graph_json"], "is_author": str(row["owner_id"]) == player_id,
            "minutes": stats.get("minutes")}


async def start(pool: asyncpg.Pool, data, player_id: str) -> str:
    parent = None
    if data.parent_session_id:
        parent = await _session(pool, data.parent_session_id, player_id)
        if str(parent["story_id"]) != data.story_id:
            raise AppError("validation_error", "回退的那一局不属于这个故事")
        path = [str(x) for x in parent["path"]]
        if not data.branch_node_id or data.branch_node_id not in path:
            raise AppError("validation_error", "分岔点不在原来那一局的路线上")
        prefix = path[: path.index(data.branch_node_id) + 1]
    else:
        prefix = []
    try:
        row = await pool.fetchrow("""
          with v as (select v.id, v.story_id, s.owner_id from story_versions v join stories s on s.id = v.story_id
                     where v.id = $2::uuid and v.story_id = $1::uuid and s.deleted_at is null)
          insert into play_sessions (story_id, story_version_id, player_id, source, is_author,
                                     parent_session_id, branch_node, path, nodes_visited, last_node)
          select v.story_id, v.id, $3, $4, v.owner_id = $3, $5::uuid, $6::uuid, $7::uuid[], cardinality($7::uuid[]),
                 $6::uuid
          from v returning id""",
            data.story_id, data.version_id, player_id, data.source,
            str(parent["id"]) if parent else None, data.branch_node_id if parent else None, prefix)
    except (asyncpg.DataError, ValueError):
        row = None
    if row is None:
        raise not_found("这个故事已经下架，或者不存在")
    return str(row["id"])


async def _current_graph(pool: asyncpg.Pool, story_id: str) -> dict:
    try:
        g = await pool.fetchval("""
          select v.graph_json from stories s join story_versions v on v.id = s.current_version_id
          where s.id = $1::uuid and s.deleted_at is null and s.visibility <> 'delisted'""", story_id)
    except (asyncpg.DataError, ValueError):
        g = None
    if g is None:
        raise not_found("这个故事已经下架，或者不存在")
    return g


async def _current_endings(pool: asyncpg.Pool, story_id: str) -> list[str]:
    g = await _current_graph(pool, story_id)
    return [n["id"] for n in g["nodes"] if n.get("is_ending")]


async def ending_shares(pool: asyncpg.Pool, story_id: str) -> dict:
    """结局页"你和 N% 的玩家走到了这里"：所有正式局（不含作者和回退局）里，各结局占已完成局的比例。只返回汇总数字。"""
    ids = await _current_endings(pool, story_id)
    rows = await pool.fetch("""
      select ending_node, count(*) as n from play_sessions
      where story_id = $1::uuid and status = 'completed' and not is_author and parent_session_id is null
        and ending_node = any($2::uuid[])
      group by ending_node""", story_id, ids)
    completed = sum(r["n"] for r in rows)
    counts = {str(r["ending_node"]): r["n"] for r in rows}
    return {"completed": completed,
            "endings": {nid: (counts.get(nid, 0) / completed if completed else None) for nid in ids}}


async def progress(pool: asyncpg.Pool, story_id: str, player_id: str | None) -> dict:
    """这个玩家在这个故事里的记录（任何一局都算，包括回退局；只保留当前版本里还在的节点和边）：
    endings 到达过的结局；visited_nodes / visited_edges 走过的场景和选择（"我玩过的"故事地图高亮用）；
    sessions 最近 50 局的记录。"""
    g = await _current_graph(pool, story_id)
    node_ids = {n["id"] for n in g["nodes"]}
    ending_ids = {n["id"] for n in g["nodes"] if n.get("is_ending")}
    edge_of = {(e["from"], e["to"]): e["id"] for e in g["edges"]}
    if player_id is None:
        return {"endings": [], "visited_nodes": [], "visited_edges": [], "sessions": []}
    rows = await pool.fetch("""
      select id, started_at, status, ending_node, path, nodes_visited, duration_ms, parent_session_id is not null as rewind
      from play_sessions where story_id = $1::uuid and player_id = $2::uuid
      order by started_at desc limit 50""", story_id, player_id)
    endings, nodes, edges = set(), set(), set()
    for r in rows:
        path = [str(x) for x in r["path"]]
        nodes.update(x for x in path if x in node_ids)
        edges.update(edge_of[(a, b)] for a, b in zip(path, path[1:]) if (a, b) in edge_of)
        if r["status"] == "completed" and r["ending_node"] and str(r["ending_node"]) in ending_ids:
            endings.add(str(r["ending_node"]))
    return {"endings": sorted(endings), "visited_nodes": sorted(nodes), "visited_edges": sorted(edges),
            "sessions": [{"id": str(r["id"]), "started_at": r["started_at"].isoformat(), "status": r["status"],
                          "ending_node": str(r["ending_node"]) if r["ending_node"] else None,
                          "nodes": r["nodes_visited"], "duration_ms": r["duration_ms"], "rewind": r["rewind"]}
                         for r in rows]}


async def _version_sets(pool, version_id: str):
    hit = _GRAPH_CACHE.get(version_id)
    if hit:
        return hit
    g = await pool.fetchval("select graph_json from story_versions where id = $1", version_id)
    sets = ({n["id"] for n in g["nodes"]}, {e["id"] for e in g["edges"]},
            {n["id"] for n in g["nodes"] if n.get("is_ending")})
    _GRAPH_CACHE[version_id] = sets
    return sets


async def _session(pool, sid: str, player_id: str):
    try:
        row = await pool.fetchrow("select * from play_sessions where id = $1::uuid", sid)
    except (asyncpg.DataError, ValueError):
        row = None
    if row is None:
        raise not_found("找不到这一局")
    if str(row["player_id"]) != player_id:
        raise AppError("session_mismatch", "游玩身份和这一局不一致")
    return row


def _ts(v: str | None):
    if not v:
        return None
    try:
        return datetime.fromisoformat(v.replace("Z", "+00:00"))
    except ValueError:
        return None


def clean_meta(e) -> dict | None:
    """填写题的判分结果：只保留 passed（布尔）和 hits（命中的要点词，最多 8 个、每个 20 字内）；其他字段一律丢弃，
    玩家写的原文不入库（ToB 技术设计 7.2）。"""
    m = e.meta
    if e.type != "choice" or not isinstance(m, dict) or not isinstance(m.get("passed"), bool):
        return None
    hits = [h[:20] for h in (m.get("hits") or []) if isinstance(h, str) and h.strip()][:8]
    return {"passed": m["passed"], "hits": hits}


async def ingest(pool: asyncpg.Pool, sid: str, raw_player_id: str, events) -> dict:
    player_id = parse_player_id(raw_player_id)
    s = await _session(pool, sid, player_id)
    vid = str(s["story_version_id"])
    node_ids, edge_ids, ending_ids = await _version_sets(pool, vid)
    keep = []
    for e in sorted(events, key=lambda x: x.seq):
        if e.node_id and e.node_id not in node_ids:
            continue
        if e.edge_id and e.edge_id not in edge_ids:
            continue
        keep.append(e)
    stored = [e for e in keep if e.type != "heartbeat"]
    rows = [{"event_id": e.event_id, "type": e.type, "node_id": e.node_id, "edge_id": e.edge_id, "seq": e.seq,
             "dwell_ms": e.dwell_ms, "client_ts": e.client_ts, "meta": clean_meta(e)} for e in stored]
    inserted: set[str] = set()
    if rows:
        ins = await pool.fetch("""
          insert into play_events (event_id, session_id, story_version_id, type, node_id, edge_id, seq, dwell_ms, client_ts,
                                   meta)
          select x.event_id, $1, $2, x.type, x.node_id, x.edge_id, x.seq, x.dwell_ms, x.client_ts, x.meta
          from jsonb_to_recordset($3::jsonb) as x(event_id uuid, type event_type, node_id uuid, edge_id uuid, seq integer,
                                                   dwell_ms integer, client_ts timestamptz, meta jsonb)
          on conflict (event_id) do nothing returning event_id""", sid, vid, rows)
        inserted = {str(r["event_id"]) for r in ins}
    # 只用这次真正写入的事件更新会话（重复上报的事件不能把路线再追加一遍）
    path = [str(p) for p in s["path"]]
    last_node = str(s["last_node"]) if s["last_node"] else None
    status, ending = s["status"], s["ending_node"]
    for e in stored:
        if e.event_id not in inserted:
            continue
        if e.type == "node_enter" and e.node_id:
            if not path or path[-1] != e.node_id:
                path.append(e.node_id)
            last_node = e.node_id
        if e.type == "ending_reach" and e.node_id in ending_ids:
            status, ending = "completed", e.node_id
    if status == "dropped":
        status = "playing"  # 判为流失后又有事件：改回 playing，继续记录
    await pool.execute("""
      update play_sessions set last_event_at = now(), path = $2::uuid[], nodes_visited = cardinality($2::uuid[]),
        last_node = $3, status = case when status = 'completed' then status else $4::session_status end,
        ending_node = coalesce(ending_node, $5),
        ended_at = case when $4 = 'completed' and ended_at is null then now()
                        when $4 = 'playing' then null else ended_at end,
        duration_ms = case when $4 = 'completed' and ended_at is null
                           then (extract(epoch from (now() - started_at)) * 1000)::int else duration_ms end
      where id = $1 and status <> 'abandoned'""", sid, path, last_node, status, ending)
    return {"accepted": len(inserted), "duplicates": len(stored) - len(inserted)}


async def end(pool: asyncpg.Pool, sid: str, raw_player_id: str, reason: str) -> None:
    player_id = parse_player_id(raw_player_id)
    await _session(pool, sid, player_id)
    await pool.execute("""
      update play_sessions set status = 'abandoned', ended_at = now(),
        duration_ms = (extract(epoch from (now() - started_at)) * 1000)::int
      where id = $1 and status in ('playing', 'dropped')""", sid)


async def my_plays(pool: asyncpg.Pool, player_id: str) -> list[dict]:
    rows = await pool.fetch("""
      select s.id, coalesce(v.title, s.title) as title, v.cover_url, v.ending_count,
        max(p.started_at) as last_played_at,
        count(distinct p.ending_node) filter (where p.status = 'completed') as endings_reached,
        sum(coalesce(p.duration_ms, 0)) as total_ms
      from play_sessions p join stories s on s.id = p.story_id
      left join story_versions v on v.id = s.current_version_id
      where p.player_id = $1 and s.deleted_at is null and s.visibility <> 'delisted'
      group by s.id, v.title, s.title, v.cover_url, v.ending_count order by max(p.started_at) desc limit 60""", player_id)
    return [{"story": {"id": str(r["id"]), "title": r["title"], "cover_url": r["cover_url"]},
             "endings_reached": r["endings_reached"], "endings_total": r["ending_count"],
             "last_played_at": r["last_played_at"].isoformat(), "total_ms": int(r["total_ms"] or 0)} for r in rows]


__all__ = ["end", "ending_shares", "ingest", "my_plays", "playable", "progress", "start", "time"]
