"""MetricsService（MVP 方案 6.2、数据库设计第 14 节、工程架构设计 8.3）。

口径：
- 只统计 is_author = false 的局（play_sessions 里本来就只有正式游玩）。
- 不统计"回到上一个分岔点"开出的回退局（parent_session_id 不为空）：那是同一次游玩的重选，算进来会重复计数。
- 完成率、平均时长只算已结束的局（completed、abandoned、dropped）；游玩次数、选择次数包括进行中的局。
- 流失只算 dropped，记在最后到达的节点；abandoned 不计入节点流失。
- "一天"按北京时间（Asia/Shanghai）划分。
"""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone

import asyncpg

from ..core.errors import AppError, not_found

RANGE_START = """(case $2::text
  when 'today' then date_trunc('day', now() at time zone 'Asia/Shanghai') at time zone 'Asia/Shanghai'
  when '7d' then now() - interval '7 days'
  when '30d' then now() - interval '30 days'
  else '-infinity'::timestamptz end)"""

SESSIONS = f"""s as (select * from play_sessions where story_version_id = any($1::uuid[]) and not is_author
                     and parent_session_id is null
                     and started_at >= {RANGE_START})"""

RANGES = ("today", "7d", "30d", "all")
CN = timezone(timedelta(hours=8))  # Asia/Shanghai，没有夏令时


def _today() -> date:
    return datetime.now(CN).date()


def _f(v):
    return float(v) if v is not None else None


async def resolve(pool: asyncpg.Pool, story, version: str | None, *, allow_all: bool = False):
    """返回 (version_ids, 当前看的那个版本的 graph_json)。version 默认当前版本；all = 全部版本合计（只有概览支持）。"""
    sid = str(story["id"])
    if version == "all":
        if not allow_all:
            raise AppError("validation_error", "只有概览支持全部版本合计")
        rows = await pool.fetch("select id, graph_json, is_current from story_versions where story_id = $1", sid)
        cur = next((r for r in rows if r["is_current"]), rows[0] if rows else None)
        return [str(r["id"]) for r in rows], (cur["graph_json"] if cur else None)
    try:
        if version:
            row = await pool.fetchrow("select id, graph_json from story_versions where id = $1::uuid and story_id = $2",
                                      version, sid)
        else:
            row = await pool.fetchrow("select id, graph_json from story_versions where story_id = $1 and is_current", sid)
    except (asyncpg.DataError, ValueError):
        row = None
    if row is None:
        if version:
            raise not_found("找不到这个版本")
        return [], None
    return [str(row["id"])], row["graph_json"]


def _rng(r: str | None) -> str:
    return r if r in RANGES else "all"


async def summary(pool, story, version, rng) -> dict:
    vids, g = await resolve(pool, story, version, allow_all=True)
    rng = _rng(rng)
    row = await pool.fetchrow(f"""
      with {SESSIONS},
      prev as (select * from play_sessions where story_version_id = any($1::uuid[]) and not is_author
               and parent_session_id is null
               and $2::text <> 'all' and started_at < {RANGE_START}
               and started_at >= {RANGE_START} - (now() - {RANGE_START}))
      select
        (select count(*) from s) as plays,
        (select count(*) from s where status = 'playing') as playing,
        (select count(distinct player_id) from s) as players,
        (select avg((status = 'completed')::int) from s where status <> 'playing') as completion_rate,
        (select avg(duration_ms) from s where status <> 'playing') as avg_duration_ms,
        (select avg(nodes_visited) from s) as avg_nodes,
        (select avg((status = 'dropped')::int) from s where status <> 'playing') as drop_rate,
        (select count(*) from prev) as prev_plays,
        (select avg((status = 'completed')::int) from prev where status <> 'playing') as prev_completion_rate,
        coalesce((select json_agg(json_build_object('node_id', ending_node, 'count', n, 'avg_duration_ms', d, 'avg_nodes', k)
                                  order by n desc)
                  from (select ending_node, count(*) n, avg(duration_ms) d, avg(nodes_visited) k
                        from s where status = 'completed' group by ending_node) x), '[]') as endings,
        coalesce((select json_object_agg(source, n) from (select source, count(*) n from s group by source) y), '{{}}') as sources
      """, vids, rng)
    titles = {n["id"]: (n["title"], n.get("ending_type")) for n in (g or {}).get("nodes", [])}
    endings_all = [n for n in (g or {}).get("nodes", []) if n.get("is_ending")]
    by_end = {str(e["node_id"]): e for e in row["endings"]}

    def _end(nid: str, title: str, ending_type) -> dict:
        e = by_end.get(nid) or {}
        return {"node_id": nid, "title": title, "ending_type": ending_type, "count": e.get("count", 0),
                "avg_duration_ms": _f(e.get("avg_duration_ms")), "avg_nodes": _f(e.get("avg_nodes"))}
    endings = [_end(n["id"], n["title"], n.get("ending_type")) for n in endings_all]
    for nid in by_end:  # 历史版本里的结局
        if nid not in titles:
            endings.append(_end(nid, "（旧版本的结局）", None))
    sources = {"community": 0, "link": 0, "direct": 0, **(row["sources"] or {})}
    return {"plays": row["plays"], "playing": row["playing"], "players": row["players"],
            "completion_rate": _f(row["completion_rate"]), "avg_duration_ms": _f(row["avg_duration_ms"]),
            "avg_nodes": _f(row["avg_nodes"]), "drop_rate": _f(row["drop_rate"]),
            "prev_plays": row["prev_plays"] if rng != "all" else None,
            "prev_completion_rate": _f(row["prev_completion_rate"]) if rng != "all" else None,
            "endings": endings, "sources": sources, "versions": vids}


def _days(rng: str, first: date | None) -> list[date]:
    today = _today()
    n = {"today": 1, "7d": 7, "30d": 30}.get(rng)
    if n is None:
        start = first or today
        n = max(1, (today - start).days + 1)
        n = min(n, 90)
    return [today - timedelta(days=i) for i in range(n - 1, -1, -1)]


async def trend(pool, story, version, rng) -> dict:
    vids, _ = await resolve(pool, story, version, allow_all=True)
    rng = _rng(rng)
    rows = await pool.fetch(f"""
      with {SESSIONS}
      select (started_at at time zone 'Asia/Shanghai')::date as d, count(*) as plays,
             avg((status = 'completed')::int) filter (where status <> 'playing') as completion_rate
      from s group by 1 order by 1""", vids, rng)
    by = {r["d"]: r for r in rows}
    days = _days(rng, rows[0]["d"] if rows else None)
    return {"days": [{"date": d.isoformat(), "plays": by[d]["plays"] if d in by else 0,
                      "completion_rate": _f(by[d]["completion_rate"]) if d in by else None} for d in days]}


async def _edge_rows(pool, vids, rng):
    return await pool.fetch(f"""
      with {SESSIONS},
      c as (select e.edge_id, e.node_id as from_node, e.session_id, s.player_id, s.status, s.last_node, s.ending_node
            from play_events e join s on s.id = e.session_id where e.type = 'choice' and e.edge_id is not null),
      dw as (select x.session_id, x.node_id, max(x.dwell_ms) as dwell_ms from play_events x join s on s.id = x.session_id
             where x.type = 'node_exit' and x.dwell_ms is not null group by x.session_id, x.node_id)
      select c.edge_id, c.from_node, count(*) as choices, count(distinct c.session_id) as sessions,
             count(distinct c.player_id) as players,
             avg((c.status = 'completed')::int) filter (where c.status <> 'playing') as completion_after,
             array_agg(c.last_node) filter (where c.status = 'dropped') as dropped_last,
             mode() within group (order by c.ending_node) filter (where c.ending_node is not null) as top_ending,
             percentile_cont(0.5) within group (order by dw.dwell_ms) as dwell_median
      from c left join dw on dw.session_id = c.session_id and dw.node_id = c.from_node
      group by c.edge_id, c.from_node""", vids, rng)


async def _edge_trend7(pool, vids) -> dict[str, list[int]]:
    rows = await pool.fetch("""
      select e.edge_id, (e.server_ts at time zone 'Asia/Shanghai')::date as d, count(*) as n
      from play_events e join play_sessions s on s.id = e.session_id
      where e.story_version_id = any($1::uuid[]) and e.type = 'choice' and not s.is_author and s.parent_session_id is null
        and e.server_ts >= now() - interval '7 days'
      group by 1, 2""", vids)
    days = _days("7d", None)
    out: dict[str, list[int]] = defaultdict(lambda: [0] * 7)
    for r in rows:
        if r["d"] in days:
            out[str(r["edge_id"])][days.index(r["d"])] = r["n"]
    return out


async def _total_sessions(pool, vids, rng) -> int:
    return await pool.fetchval(f"with {SESSIONS} select count(*) from s", vids, rng)


async def edges(pool, story, version, rng, sort: str | None = None, from_node: str | None = None) -> list[dict]:
    vids, g = await resolve(pool, story, version)
    if not g:
        return []
    rng = _rng(rng)
    rows = {str(r["edge_id"]): r for r in await _edge_rows(pool, vids, rng)}
    total = await _total_sessions(pool, vids, rng)
    trend7 = await _edge_trend7(pool, vids)
    titles = {n["id"]: n["title"] for n in g["nodes"]}
    by_from = Counter()
    for r in rows.values():
        by_from[str(r["from_node"])] += r["choices"]
    out = []
    for e in g["edges"]:
        r = rows.get(e["id"])
        choices = r["choices"] if r else 0
        dropped = [str(x) for x in (r["dropped_last"] or [])] if r else []
        out.append({
            "edge_id": e["id"], "from_node": e["from"], "to_node": e["to"], "from_title": titles.get(e["from"]),
            "to_title": titles.get(e["to"]), "label": e["label"], "choices": choices,
            "share_in_node": (choices / by_from[e["from"]]) if by_from[e["from"]] else None,
            "share_global": (r["sessions"] / total) if (r and total) else (0.0 if total else None),
            "players": r["players"] if r else 0,
            "dwell_median_ms": _f(r["dwell_median"]) if r else None,
            "completion_after": _f(r["completion_after"]) if r else None,
            "drops_after": sum(1 for x in dropped if x == e["to"]),
            "top_ending": titles.get(str(r["top_ending"])) if r and r["top_ending"] else None,
            "trend7d": trend7.get(e["id"], [0] * 7),
        })
    if from_node:
        out = [x for x in out if x["from_node"] == from_node]
    if sort:
        key = sort.lstrip("-")
        if out and key in out[0]:
            out.sort(key=lambda x: (x[key] is None, x[key] if x[key] is not None else 0), reverse=sort.startswith("-"))
    return out


async def edge_trend(pool, story, eid: str, version, rng) -> dict:
    vids, _ = await resolve(pool, story, version)
    rng = _rng(rng)
    rows = await pool.fetch(f"""
      with {SESSIONS}
      select (e.server_ts at time zone 'Asia/Shanghai')::date as d, count(*) as n
      from play_events e join s on s.id = e.session_id
      where e.type = 'choice' and e.edge_id = $3::uuid group by 1 order by 1""", vids, rng, eid)
    by = {r["d"]: r["n"] for r in rows}
    days = _days(rng if rng != "all" else "30d", None)
    return {"days": [{"date": d.isoformat(), "choices": by.get(d, 0)} for d in days]}


async def _node_rows(pool, vids, rng):
    return await pool.fetch(f"""
      with {SESSIONS},
      reach as (select e.node_id, count(distinct e.session_id) as reaches, count(distinct s.player_id) as players
                from play_events e join s on s.id = e.session_id where e.type = 'node_enter' group by e.node_id),
      dwell as (select e.node_id, percentile_cont(0.5) within group (order by e.dwell_ms) as med
                from play_events e join s on s.id = e.session_id where e.type = 'node_exit' and e.dwell_ms is not null
                group by e.node_id),
      drops as (select last_node as node_id, count(*) as drops from s where status = 'dropped' group by last_node)
      select coalesce(r.node_id, d.node_id, w.node_id) as node_id, coalesce(r.reaches, 0) as reaches,
             coalesce(r.players, 0) as players, coalesce(d.drops, 0) as drops, w.med as dwell_median
      from reach r full join drops d on d.node_id = r.node_id full join dwell w on w.node_id = coalesce(r.node_id, d.node_id)""",
        vids, rng)


async def nodes(pool, story, version, rng) -> list[dict]:
    vids, g = await resolve(pool, story, version)
    if not g:
        return []
    rng = _rng(rng)
    rows = {str(r["node_id"]): r for r in await _node_rows(pool, vids, rng) if r["node_id"]}
    total = await _total_sessions(pool, vids, rng)
    outdeg = Counter(e["from"] for e in g["edges"])
    out = []
    for n in g["nodes"]:
        r = rows.get(n["id"])
        reaches = r["reaches"] if r else 0
        drops = r["drops"] if r else 0
        out.append({"node_id": n["id"], "title": n["title"], "is_ending": n.get("is_ending", False),
                    "ending_type": n.get("ending_type"), "reaches": reaches, "players": r["players"] if r else 0,
                    "reach_rate": (reaches / total) if total else None,
                    "dwell_median_ms": _f(r["dwell_median"]) if r else None, "drops": drops,
                    "drop_rate": (drops / reaches) if reaches else None, "out_degree": outdeg.get(n["id"], 0)})
    return out


async def top_paths(pool, vids, rng, limit: int = 3) -> list[dict]:
    rows = await pool.fetch(f"""
      with {SESSIONS}
      select path, ending_node, count(*) as n from s where status = 'completed' and cardinality(path) > 0
      group by path, ending_node order by n desc limit {int(limit)}""", vids, rng)
    total = sum(r["n"] for r in rows) or 1
    return [{"path": [str(p) for p in r["path"]], "ending_node": str(r["ending_node"]) if r["ending_node"] else None,
             "sessions": r["n"], "share": r["n"] / total} for r in rows]


async def map_view(pool, story, version, rng) -> dict:
    """地图数据视图：所选版本的快照 + 节点和边的统计 + 热门路线。"""
    vids, g = await resolve(pool, story, version)
    if not g:
        return {"version_id": None, "graph": None, "nodes": {}, "edges": {}, "top_paths": [], "plays": 0}
    rng = _rng(rng)
    ns = await nodes(pool, story, vids[0], rng)
    es = await edges(pool, story, vids[0], rng)
    total = await _total_sessions(pool, vids, rng)
    summ = await pool.fetch(f"with {SESSIONS} select ending_node, count(*) n from s where status = 'completed' group by 1",
                            vids, rng)
    completed = sum(r["n"] for r in summ)
    ending_share = {str(r["ending_node"]): r["n"] / completed for r in summ if r["ending_node"] and completed}
    for n in ns:
        n["ending_share"] = ending_share.get(n["node_id"]) if n["is_ending"] else None
    return {"version_id": vids[0], "graph": g, "plays": total, "nodes": {n["node_id"]: n for n in ns},
            "edges": {e["edge_id"]: e for e in es}, "top_paths": await top_paths(pool, vids, rng),
            "completed": completed}


async def overview(pool, player_id: str) -> dict:
    """全部作品：所有已发布作品（所有版本合计）。trend30d 是近 30 天每天的局数（北京时间，最后一项是今天）。"""
    rows = await pool.fetch("""
      with st as (select s.id, s.title, s.idea, s.visibility, s.updated_at, v.cover_url, v.version_no, v.node_count,
                         v.ending_count
                  from stories s join story_versions v on v.id = s.current_version_id
                  where s.owner_id = $1 and s.deleted_at is null),
      ps as (select p.* from play_sessions p join st on st.id = p.story_id where not p.is_author and p.parent_session_id is null)
      select st.id, coalesce(st.title, left(st.idea, 12)) as title, st.cover_url, st.visibility, st.version_no,
        st.node_count, st.ending_count,
        (select count(*) from ps where ps.story_id = st.id) as plays,
        (select count(distinct player_id) from ps where ps.story_id = st.id) as players,
        (select avg((status = 'completed')::int) from ps where ps.story_id = st.id and status <> 'playing') as completion_rate,
        (select avg((status = 'dropped')::int) from ps where ps.story_id = st.id and status <> 'playing') as drop_rate,
        (select max(started_at) from ps where ps.story_id = st.id) as last_played_at,
        (select array_agg(coalesce(c.n, 0) order by g.d) from generate_series(
            (now() at time zone 'Asia/Shanghai')::date - 29, (now() at time zone 'Asia/Shanghai')::date, interval '1 day') g(d)
          left join (select (started_at at time zone 'Asia/Shanghai')::date as d, count(*) as n from ps
                     where ps.story_id = st.id group by 1) c on c.d = g.d::date) as trend30d
      from st order by st.updated_at desc""", player_id)
    totals = await pool.fetchrow("""
      select count(*) as plays, count(distinct p.player_id) as players,
             avg((p.status = 'completed')::int) filter (where p.status <> 'playing') as completion_rate
      from play_sessions p join stories s on s.id = p.story_id
      where s.owner_id = $1 and s.deleted_at is null and not p.is_author
        and p.parent_session_id is null""", player_id)
    return {"totals": {"plays": totals["plays"], "players": totals["players"],
                       "completion_rate": _f(totals["completion_rate"])},
            "works": [{"story_id": str(r["id"]), "title": r["title"], "cover_url": r["cover_url"],
                       "visibility": r["visibility"], "version_no": r["version_no"], "nodes": r["node_count"],
                       "endings": r["ending_count"], "plays": r["plays"], "players": r["players"],
                       "completion_rate": _f(r["completion_rate"]), "drop_rate": _f(r["drop_rate"]),
                       "last_played_at": r["last_played_at"].isoformat() if r["last_played_at"] else None,
                       "trend30d": list(r["trend30d"] or [])} for r in rows]}
