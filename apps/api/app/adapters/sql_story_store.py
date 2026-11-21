"""ports.StoryStore 的 Postgres 实现（工程架构设计 9.3）。

写草稿图时也让 revision+1，并把新 revision 带在事件里，前端用它更新本地修订号。
"""
from __future__ import annotations

import hashlib
import json

import asyncpg
from inplay_engine.contracts.settings import GenerationSettings
from inplay_engine.contracts import (
    STAGE_ORDER,
    CharacterBible,
    CharacterProfile,
    GraphPatch,
    PlotOutline,
    SceneContent,
    SkeletonEdge,
    SkeletonNode,
    StoryBrief,
)
from inplay_engine.ports import CallRecord
from inplay_engine.tools.patch import apply_patch, skeleton_to_node, unique_key

from ..db.models import CHAR_JSON, EDGE_JSON, NODE_JSON, character_from, edge_from, node_from
from ..db.repos import graph as graph_repo
from ..db.repos.graph import BUMP, diff_sql, edge_payload, new_uuid, node_payload


class SqlStoryStore:
    def __init__(self, pool: asyncpg.Pool):
        self.pool = pool

    # —— 设定 ——
    async def load_idea(self, story_id):
        return await self.pool.fetchval("select idea from stories where id = $1", story_id)

    async def load_brief(self, story_id):
        row = await self.pool.fetchrow(
            "select version, brief from story_briefs where story_id = $1 order by version desc limit 1", story_id)
        return (row["version"], StoryBrief.model_validate(row["brief"])) if row else None

    async def save_brief(self, story_id, brief: StoryBrief, source):
        data = brief.model_dump(mode="json")
        h = hashlib.sha1(json.dumps(data, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]
        return await self.pool.fetchval("""
          with v as (select coalesce(max(version), 0) + 1 as version from story_briefs where story_id = $1),
          ins as (insert into story_briefs (story_id, version, brief, source, hash)
                  select $1, v.version, $2, $3, $4 from v returning version),
          upd as (update stories set title = $5, logline = $6, current_brief_version = (select version from ins)
                  where id = $1)
          select version from ins""", story_id, data, source, h, brief.title, brief.logline)

    # —— 角色 ——
    async def load_characters(self, story_id):
        row = await self.pool.fetchrow(f"""
          select s.characters_locked_at is not null as locked,
            coalesce((select json_agg({CHAR_JSON} order by c.sort_order, c.created_at) from characters c
                      where c.story_id = s.id), '[]') as chars
          from stories s where s.id = $1""", story_id)
        return CharacterBible(locked=row["locked"], characters=[character_from(c) for c in row["chars"]])

    async def insert_characters(self, story_id, profiles: list[CharacterProfile], key_ids: dict[str, str] | None = None):
        key_to_id = dict(key_ids) if key_ids else {p.key: new_uuid() for p in profiles}
        base = 0 if key_ids else await self.pool.fetchval(
            "select coalesce(max(sort_order) + 1, 0) from characters where story_id = $1", story_id)
        rows = []
        for i, p in enumerate(profiles):
            rels = [{"target": key_to_id[r.target], "relation": r.relation} for r in p.relationships if r.target in key_to_id]
            rows.append({"id": key_to_id[p.key], "key": p.key, "name": p.name, "role": p.role,
                         "narrative_function": p.narrative_function, "personality": p.personality,
                         "motivation": p.motivation, "secret": p.secret, "speech_style": p.speech_style,
                         "relationships": rels, "bio": p.bio, "appearance": p.appearance,
                         "is_user_created": p.is_user_created, "sort_order": p.sort_order if key_ids else base + i})
        res = await self.pool.fetch(f"""
          with ins as (
            insert into characters (id, story_id, key, name, role, narrative_function, personality, motivation, secret,
                                    speech_style, relationships, bio, appearance, is_user_created, sort_order)
            select x.id, $1, x.key, x.name, x.role, x.narrative_function, coalesce(x.personality, '{{}}'), x.motivation,
                   x.secret, x.speech_style, coalesce(x.relationships, '[]'), x.bio, x.appearance,
                   coalesce(x.is_user_created, false), x.sort_order
            from jsonb_to_recordset($2::jsonb) as x(id uuid, key text, name text, role text, narrative_function narrative_fn,
                 personality text[], motivation text, secret text, speech_style text, relationships jsonb, bio text,
                 appearance text, is_user_created boolean, sort_order integer)
            on conflict (story_id, key) do nothing
            returning *)
          select {CHAR_JSON} as c from ins c order by c.sort_order""", story_id, rows)
        return [character_from(r["c"]) for r in res]

    async def update_character(self, character_id, fields: dict, *, only_empty: bool):
        row = await self.pool.fetchrow(f"select {CHAR_JSON} as c from characters c where c.id = $1", character_id)
        cur = character_from(row["c"])
        patch = {}
        for k, v in fields.items():
            if k not in ("name", "role", "personality", "motivation", "speech_style", "bio", "appearance", "secret",
                         "relationships"):
                continue
            if k == "relationships":
                v = json.dumps([r if isinstance(r, dict) else r.model_dump() for r in v], ensure_ascii=False)
            if only_empty and getattr(cur, k):
                continue
            patch[k] = v
        if patch:
            sets = ", ".join(f"{k} = ${i + 2}" + ("::jsonb" if k == "relationships" else "") for i, k in enumerate(patch))
            await self.pool.execute(f"update characters set {sets} where id = $1", character_id, *patch.values())
        row = await self.pool.fetchrow(f"select {CHAR_JSON} as c from characters c where c.id = $1", character_id)
        return character_from(row["c"])

    async def clear_characters(self, story_id):
        await self.pool.execute("delete from characters where story_id = $1", story_id)

    async def set_character_avatar(self, character_id, asset_id):
        row = await self.pool.fetchrow(f"""
          with u as (update characters set avatar_asset_id = $2 where id = $1 returning *)
          select {CHAR_JSON} as c from u c""", character_id, asset_id)
        return character_from(row["c"])

    # —— 故事地图 ——
    async def load_graph(self, story_id):
        return await graph_repo.load(self.pool, story_id)  # 只读，走连接池（断线时会重试）

    async def clear_graph(self, story_id):
        return await self.pool.fetchval("""
          with d as (delete from nodes where story_id = $1),
          u as (update stories set revision = revision + 1 where id = $1 returning revision)
          select revision from u""", story_id)

    async def _write(self, story_id, *, added_nodes=(), added_edges=(), removed_node_ids=(), removed_edge_ids=(),
                     updated_nodes=()) -> int:
        sql = f"with {BUMP}, {diff_sql(2)} select (select revision from guard) as revision"
        return await self.pool.fetchval(
            sql, story_id, list(removed_edge_ids), list(removed_node_ids),
            [node_payload(n) for n in added_nodes], [edge_payload(e) for e in added_edges],
            [{"id": n.id, "is_ending": n.is_ending, "ending_type": n.ending_type} for n in updated_nodes])

    async def insert_chunk(self, story_id, nodes: list[SkeletonNode], edges: list[SkeletonEdge], key_map, *,
                           make_start=None):
        graph = await self.load_graph(story_id)
        chars = {c.id for c in (await self.load_characters(story_id)).characters}
        used = {n.key for n in graph.nodes}
        added = []
        for s in nodes:
            k = unique_key(s.key, used)
            used.add(k)
            n = skeleton_to_node(s, new_uuid(), k, chars)
            if make_start and s.key == make_start:
                n.is_start = True
            key_map[s.key] = n.id
            graph.nodes.append(n)
            added.append(n)
        _, res = apply_patch(graph, GraphPatch(ops=[{"op": "add_edge", "edge": e} for e in edges]), key_map,
                                   new_uuid, chars)
        rev = await self._write(story_id, added_nodes=added, added_edges=res.added_edges)
        return added, res.added_edges, rev

    async def apply_patch(self, story_id, patch: GraphPatch, key_map):
        graph = await self.load_graph(story_id)
        chars = {c.id for c in (await self.load_characters(story_id)).characters}
        _, res = apply_patch(graph, patch, key_map, new_uuid, chars)
        res.revision = await self._write(story_id, added_nodes=res.added_nodes, added_edges=res.added_edges,
                                         removed_node_ids=res.removed_node_ids, removed_edge_ids=res.removed_edge_ids,
                                         updated_nodes=res.updated_nodes)
        return res

    async def set_knowledge(self, story_id, nodes: list[dict], edges: list[dict]):
        """知识库模式：更新节点的知识点、引文、填写题、出局原因，和出边的判定、原话出处、条件（只改给出的键）。"""
        row = await self.pool.fetchrow(f"""
          with un as (update nodes n set
              point_ids = case when x.d ? 'point_ids'
                               then array(select jsonb_array_elements_text(x.d->'point_ids'))::uuid[] else n.point_ids end,
              citations = case when x.d ? 'citations' then x.d->'citations' else n.citations end,
              interaction = case when x.d ? 'interaction' then nullif(x.d->'interaction', 'null'::jsonb) else n.interaction end,
              ending_reason = case when x.d ? 'ending_reason' then x.d->>'ending_reason' else n.ending_reason end,
              ending_citation = case when x.d ? 'ending_citation' then nullif(x.d->'ending_citation', 'null'::jsonb)
                                     else n.ending_citation end
            from jsonb_array_elements($2::jsonb) as x(d) where n.id = (x.d->>'id')::uuid and n.story_id = $1 returning n.*),
          ue as (update edges e set
              assessment = case when x.d ? 'assessment' then nullif(x.d->'assessment', 'null'::jsonb) else e.assessment end,
              quote_ref = case when x.d ? 'quote_ref' then nullif(x.d->'quote_ref', 'null'::jsonb) else e.quote_ref end,
              condition = case when x.d ? 'condition' then x.d->>'condition' else e.condition end
            from jsonb_array_elements($3::jsonb) as x(d) where e.id = (x.d->>'id')::uuid and e.story_id = $1 returning e.*),
          b as (update stories set revision = revision + 1 where id = $1 returning revision)
          select (select revision from b) as revision,
            coalesce((select json_agg({NODE_JSON}) from un n), '[]') as nodes,
            coalesce((select json_agg({EDGE_JSON}) from ue e), '[]') as edges""", story_id, nodes, edges)
        return [node_from(n) for n in row["nodes"]], [edge_from(e) for e in row["edges"]], row["revision"]

    async def save_outline(self, story_id, outline: PlotOutline, brief_version):
        return await self.pool.fetchval("""
          insert into plot_outlines (story_id, version, brief_version, outline)
          select $1, coalesce(max(version), 0) + 1, $2, $3 from plot_outlines where story_id = $1
          returning version""", story_id, brief_version, outline.model_dump(mode="json"))

    async def set_node_content(self, node_id, scene: SceneContent | None, status):
        if scene is None:
            row = await self.pool.fetchrow(f"""
              with u as (update nodes set content_status = $2 where id = $1 returning *),
              b as (update stories set revision = revision + 1 where id = (select story_id from u) returning revision)
              select {NODE_JSON} as node, (select revision from b) as revision from u n""", node_id, status)
        else:
            row = await self.pool.fetchrow(f"""
              with u as (update nodes set narration = $2, lines = $3, mood = $4, choice_setup = $5, visual_brief = $6,
                           content_status = $7,
                           image_status = case when image_status = 'rendering' then image_status else 'dirty' end
                         where id = $1 returning *),
              b as (update stories set revision = revision + 1 where id = (select story_id from u) returning revision)
              select {NODE_JSON} as node, (select revision from b) as revision from u n""",
                node_id, scene.narration, [l.model_dump() for l in scene.lines], scene.mood, scene.choice_setup,
                scene.visual_brief.model_dump(), status)
        return node_from(row["node"]), row["revision"]

    async def set_node_image(self, node_id, asset_id, status):
        row = await self.pool.fetchrow(f"""
          with u as (update nodes set image_status = $2, image_asset_id = coalesce($3, image_asset_id)
                     where id = $1 returning *)
          select {NODE_JSON} as node from u n""", node_id, status, asset_id)
        return node_from(row["node"])

    # —— 阶段、任务 ——
    async def advance_stage(self, story_id, to):
        """只往前走。"""
        later = [s for s, i in STAGE_ORDER.items() if i < STAGE_ORDER[to]]
        r = await self.pool.fetchval("update stories set stage = $2 where id = $1 and stage = any($3::story_stage[]) "
                                     "returning id", story_id, to, later)
        return r is not None

    async def update_progress(self, job_id, progress):
        await self.pool.execute("update generation_jobs set progress = $2, heartbeat_at = now() where id = $1",
                                job_id, progress)

    async def load_settings(self, story_id):
        raw = await self.pool.fetchval("select generation_settings from stories where id = $1", story_id)
        return GenerationSettings.model_validate(raw or {})

    async def load_treatment(self, story_id):
        return await self.pool.fetchval("select treatment from stories where id = $1", story_id)

    async def save_treatment(self, story_id, text, source):
        await self.pool.execute("""update stories set treatment = $2, treatment_source = $3::item_source,
                                   treatment_updated_at = now() where id = $1""", story_id, text, source)

    async def is_cancelled(self, job_id):
        return (await self.pool.fetchval("select status from generation_jobs where id = $1", job_id)) == "cancelled"

    async def record_call(self, call: CallRecord):
        await self.pool.execute("""
          insert into llm_calls (job_id, story_id, agent_node, kind, model, tokens_in, tokens_out, images, latency_ms,
                                 cost_cents, ok, error, tokens_cached)
          values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)""",
            call.job_id, call.story_id, call.agent_node, call.kind, call.model, call.tokens_in, call.tokens_out,
            call.images, call.latency_ms, call.cost_cents, call.ok, call.error, call.tokens_cached)
