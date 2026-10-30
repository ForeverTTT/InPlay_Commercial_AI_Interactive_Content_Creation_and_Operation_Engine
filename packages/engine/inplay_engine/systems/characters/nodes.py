"""② 角色设计系统的节点（Agent 架构方案第 4 节）。"""
from __future__ import annotations

import logging
import time

from langchain_core.runnables import RunnableConfig
from langgraph.types import Send

from ...contracts import (
    AvatarReady,
    CastPlan,
    CharacterAdded,
    CharacterCompletion,
    CharacterProfile,
    CharacterUpdated,
    JobError,
    Limits,
    StoryBrief,
)
from ...deps import EngineDeps, deps_of
from ...llm import usd_to_cents
from ...ports import CallRecord, ImageMeta
from ..common import brief_context, character_card, dumps, seed_of

log = logging.getLogger("inplay.characters")


async def cast_planner(state: dict, config: RunnableConfig) -> dict:
    deps = deps_of(config)
    await deps.check_cancelled()
    await deps.progress("characters", "角色正在登场")
    msgs, v = deps.prompts.render("characters.cast_planner", brief=brief_context(state["brief"]))
    plan = await deps.llm.call("mid", CastPlan, msgs, node="characters.cast_planner", prompt_version=v,
                               temperature=0.7, fake_ctx={})
    slots = plan.slots[:5]
    if not any(s.narrative_function == "protagonist" for s in slots) and slots:
        slots[0].narrative_function = "protagonist"
    for i, s in enumerate(slots):
        s.slot_key = f"c{i + 1}"
    return {"plan": CastPlan(slots=slots)}


def fan_out_writers(state: dict) -> list[Send]:
    plan: CastPlan = state["plan"]
    return [Send("character_writer", {"brief": state["brief"], "plan": plan, "slot": s, "index": i})
            for i, s in enumerate(plan.slots)]


async def character_writer(state: dict, config: RunnableConfig) -> dict:
    deps = deps_of(config)
    slot = state["slot"]
    msgs, v = deps.prompts.render("characters.writer", brief=brief_context(state["brief"]), plan=dumps(state["plan"]),
                                  slot=dumps(slot))
    p = await deps.llm.call("mid", CharacterProfile, msgs, node="characters.writer", prompt_version=v,
                            temperature=0.85, fake_ctx={"slot": slot.model_dump(), "index": state["index"]})
    p.key = slot.slot_key
    p.narrative_function = slot.narrative_function
    p.sort_order = state["index"]
    p.id = None
    p.avatar_url = None
    p.is_user_created = False
    return {"profiles": [p]}


async def cast_assembler(state: dict, config: RunnableConfig) -> dict:
    """汇总所有角色、补全关系图、写库，推送 character_added。"""
    deps = deps_of(config)
    profiles = sorted(state.get("profiles", []), key=lambda p: p.sort_order)[: Limits.CHARACTERS_MAX]
    seen = set()
    for p in profiles:  # 重名时加后缀
        if p.name in seen:
            p.name = f"{p.name}·{p.key}"
        seen.add(p.name)
        p.name = p.name[:20]
        p.role = (p.role or "角色")[:20]
    keys = {p.key for p in profiles}
    for p in profiles:
        p.relationships = [r for r in p.relationships if r.target in keys and r.target != p.key]
    saved = await deps.store.insert_characters(deps.story_id, profiles)
    for c in saved:
        await deps.emit(CharacterAdded, character=c)
    return {"characters": saved}


def fan_out_avatars(state: dict) -> list[Send]:
    return [Send("avatar_generator", {"brief": state["brief"], "character": c}) for c in state.get("characters", [])]


def avatar_prompt(brief: StoryBrief, c: CharacterProfile) -> str:
    return (f"{brief.art_style.description}。角色肖像，半身像，人物居中，面向镜头略侧，表情自然，"
            f"背景是与故事相关的柔和虚化环境（{brief.setting.place}）。人物：{c.appearance or c.name}，身份是{c.role}。"
            f"画面中不要出现任何文字。")


async def generate_avatar(deps: EngineDeps, brief: StoryBrief, c: CharacterProfile) -> bool:
    prompt = avatar_prompt(brief, c)
    t0 = time.perf_counter()
    try:
        async with deps.image_sem:
            res = await deps.images.generate(prompt, negative=brief.art_style.negative, seed=seed_of(c.id or c.key),
                                             aspect="3:4")
    except Exception as e:
        log.warning("avatar failed for %s: %s", c.id, e)
        await deps.store.record_call(CallRecord(deps.job_id, deps.story_id, "characters.avatar_generator", "image",
                                                getattr(deps.images, "model", "?"), latency_ms=int((time.perf_counter() - t0) * 1000),
                                                ok=False, error=str(e)[:500]))
        await deps.emit(JobError, code="avatar_failed", message=f"{c.name}的头像没能画成：{e}", target=c.id)
        return False
    cents = usd_to_cents(res.cost_usd, deps.settings.usd_cny_rate)
    await deps.store.record_call(CallRecord(deps.job_id, deps.story_id, "characters.avatar_generator", "image",
                                            res.model, images=1, latency_ms=res.latency_ms, cost_cents=cents))
    deps.ledger.add("characters.avatar_generator", 0, 0, 1, cents)
    aid, url = await deps.assets.save_image(deps.story_id, "character", c.id, res.data, ImageMeta(
        prompt=prompt, seed=seed_of(c.id or c.key), provider=res.provider, model=res.model, aspect="3:4",
        cost_cents=cents))
    await deps.store.set_character_avatar(c.id, aid)
    await deps.emit(AvatarReady, id=c.id, url=url)
    return True


async def avatar_generator(state: dict, config: RunnableConfig) -> dict:
    deps = deps_of(config)
    await deps.check_cancelled()
    ok = await generate_avatar(deps, state["brief"], state["character"])
    return {"avatars_done": [state["character"].id] if ok else []}


async def character_completer(state: dict, config: RunnableConfig) -> dict:
    """为用户新增或修改的角色补全空着的字段，不修改用户已经填写的字段。"""
    deps = deps_of(config)
    c: CharacterProfile = state["character"]
    others = [character_card(o) for o in state.get("others", []) if o.id != c.id]
    current = {k: getattr(c, k) for k in ("name", "role", "personality", "motivation", "speech_style", "bio", "appearance")}
    msgs, v = deps.prompts.render("characters.completer", brief=brief_context(state["brief"]), others=dumps(others),
                                  character=dumps(current))
    comp = await deps.llm.call("mid", CharacterCompletion, msgs, node="characters.completer", prompt_version=v,
                               temperature=0.7, fake_ctx={"character": current})
    fields = {k: v for k, v in comp.model_dump().items() if v}
    updated = await deps.store.update_character(c.id, fields, only_empty=True)
    await deps.emit(CharacterUpdated, character=updated)
    return {"character": updated}
