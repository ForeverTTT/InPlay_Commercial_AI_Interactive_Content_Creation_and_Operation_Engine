"""CharacterService（工程架构设计 8.4）：锁定后抛 characters_locked；数量 2–6；确认时检查头像全部生成好。"""
from __future__ import annotations

import uuid

import asyncpg
from inplay_engine.contracts import Limits, stage_at_least

from ..core.errors import AppError
from ..db.models import CHAR_JSON, character_from
from . import jobs, stories


def _assert_unlocked(story) -> None:
    if story["characters_locked_at"] is not None:
        raise AppError("characters_locked", "角色已经确认锁定，不能再修改")


async def create(pool: asyncpg.Pool, story, data) -> dict:
    _assert_unlocked(story)
    row = await pool.fetchrow(f"""
      with cnt as (select count(*) as n, coalesce(max(sort_order) + 1, 0) as next from characters where story_id = $1),
      ins as (insert into characters (story_id, key, name, role, personality, motivation, speech_style, bio, appearance,
                                      is_user_created, sort_order)
              select $1, $2, $3, $4, $5, $6, $7, $8, $9, true, cnt.next from cnt where cnt.n < $10 returning *)
      select {CHAR_JSON} as c from ins c""", str(story["id"]), f"u{uuid.uuid4().hex[:6]}", data.name.strip(),
        data.role.strip() or "角色", data.personality, data.motivation, data.speech_style, data.bio, data.appearance,
        Limits.CHARACTERS_MAX)
    if row is None:
        raise AppError("validation_error", f"每个故事最多 {Limits.CHARACTERS_MAX} 个角色")
    return character_from(row["c"]).model_dump(mode="json")


async def update(pool: asyncpg.Pool, story, cid: str, patch) -> dict:
    _assert_unlocked(story)
    fields = {k: v for k, v in patch.model_dump(exclude_unset=True).items()}
    if fields:
        sets = ", ".join(f"{k} = ${i + 2}" for i, k in enumerate(fields))
        await pool.execute(f"update characters set {sets} where id = $1", cid, *fields.values())
    row = await pool.fetchrow(f"select {CHAR_JSON} as c from characters c where c.id = $1", cid)
    return character_from(row["c"]).model_dump(mode="json")


async def delete(pool: asyncpg.Pool, story, cid: str) -> None:
    """删除角色时，在同一条语句里清理其他角色 relationships 中指向它的条目。"""
    _assert_unlocked(story)
    await pool.execute("""
      with d as (delete from characters where id = $1 returning story_id)
      update characters c set relationships = coalesce(
        (select jsonb_agg(r) from jsonb_array_elements(c.relationships) r
          where coalesce(r->>'target', r->>'target_id') <> $1::text), '[]')
      where c.story_id = (select story_id from d) and c.id <> $1""", cid)


async def complete(pool, arq, story, cid: str, player_id: str) -> dict:
    _assert_unlocked(story)
    return await jobs.enqueue(pool, arq, str(story["id"]), "complete_character", target_id=cid,
                              params={"character_id": cid}, created_by=player_id)


async def avatar(pool, arq, story, cid: str, player_id: str) -> dict:
    _assert_unlocked(story)
    return await jobs.enqueue(pool, arq, str(story["id"]), "avatar", target_id=cid, params={"character_id": cid},
                              created_by=player_id)


async def regenerate(pool, arq, story, player_id: str) -> dict:
    _assert_unlocked(story)
    has_brief = await pool.fetchval("select exists (select 1 from story_briefs where story_id = $1)", story["id"])
    return await jobs.enqueue(pool, arq, str(story["id"]), "intent_characters",
                              params={"only": "characters"} if has_brief else {}, created_by=player_id)


async def confirm(pool, arq, story, player_id: str) -> dict:
    """检查 2–6 个、头像全部 ready → 锁定 → 投 storyline。已锁定再确认：返回当前状态和已有任务（幂等）。"""
    sid = str(story["id"])
    if story["characters_locked_at"] is not None:
        d = await stories.detail(pool, sid)
        job = next((j for j in d["active_jobs"] if j["system"] == "storyline"), None)
        return {"story": d, "job": job}
    if not stage_at_least(story["stage"], "characters"):
        raise AppError("stage_not_allowed", "角色还在生成中")
    row = await pool.fetchrow("""
      select count(*) as n, count(*) filter (where avatar_asset_id is null) as no_avatar,
        exists (select 1 from generation_jobs j where j.story_id = $1 and j.status in ('queued', 'running')) as busy
      from characters where story_id = $1""", sid)
    issues = []
    if not (Limits.CHARACTERS_MIN <= row["n"] <= Limits.CHARACTERS_MAX):
        issues.append(f"角色数需要在 {Limits.CHARACTERS_MIN}–{Limits.CHARACTERS_MAX} 个之间，现在有 {row['n']} 个")
    if row["no_avatar"]:
        issues.append(f"还有 {row['no_avatar']} 个角色的头像没有生成好")
    if row["busy"]:
        issues.append("还有角色正在生成中")
    if issues:
        raise AppError("confirm_blocked", "；".join(issues), {"issues": issues})
    await pool.execute("""
      update stories set characters_locked_at = now(),
        stage = case when stage in ('idea', 'characters') then 'characters_locked'::story_stage else stage end
      where id = $1 and characters_locked_at is null""", sid)
    job = await jobs.enqueue(pool, arq, sid, "storyline", created_by=player_id)
    return {"story": await stories.detail(pool, sid), "job": job}
