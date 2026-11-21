"""② 角色设计系统的节点（Agent 架构方案第 4 节）。"""
from __future__ import annotations

import asyncio
import logging
import time
import uuid

from langchain_core.runnables import RunnableConfig
from langgraph.types import Send

from ...errors import QuotaExceeded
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
    StoryTreatment,
    TreatmentReady,
)
from ...deps import EngineDeps, deps_of
from ...llm import usd_to_cents
from ...ports import CallRecord, ImageMeta
from ..common import brief_context, character_card, dumps, identity_negative, person_line, seed_of

def new_uuid() -> str:
    return str(uuid.uuid4())


log = logging.getLogger("inplay.characters")


async def cast_planner(state: dict, config: RunnableConfig) -> dict:
    deps = deps_of(config)
    await deps.check_cancelled()
    await deps.progress("characters", "角色正在登场")
    lo, hi = deps.generation.characters
    msgs, v = deps.prompts.render("characters.cast_planner", brief=brief_context(state["brief"]), lo=lo, hi=hi)
    plan = await deps.llm.call("mid", CastPlan, msgs, node="characters.cast_planner", prompt_version=v,
                               temperature=0.7, fake_ctx={})
    slots = plan.slots[:hi]
    if not any(s.narrative_function == "protagonist" for s in slots) and slots:
        slots[0].narrative_function = "protagonist"
    for i, s in enumerate(slots):
        s.slot_key = f"c{i + 1}"
    return {"plan": CastPlan(slots=slots)}


def fan_out_writers(state: dict) -> list[Send]:
    plan: CastPlan = state["plan"]
    return [Send("character_writer", {"brief": state["brief"], "plan": plan, "slot": s, "index": i})
            for i, s in enumerate(plan.slots)]


async def write_character(deps: EngineDeps, brief: StoryBrief, plan: CastPlan, slot, index: int) -> CharacterProfile:
    return (await character_writer({"brief": brief, "plan": plan, "slot": slot, "index": index},
                                   {"configurable": {"deps": deps}}))["profiles"][0]


async def character_writer(state: dict, config: RunnableConfig) -> dict:
    deps = deps_of(config)
    slot = state["slot"]
    msgs, v = deps.prompts.render("characters.writer", brief=brief_context(state["brief"]), plan=dumps(state["plan"]),
                                  slot=dumps(slot), knowledge=deps.kb_text("domain"))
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


TREATMENT_MAX = 3000


async def write_treatment(deps: EngineDeps, brief: StoryBrief, characters: list[CharacterProfile]) -> str:
    """文字版故事：角色确定后写一篇完整的故事，存库并推送（作者先读、可以改，故事线按它来规划）。"""
    g = deps.generation
    await deps.progress("treatment", "文字版故事正在落笔")
    msgs, v = deps.prompts.render(
        "characters.treatment", brief=brief_context(brief), characters=dumps([character_card(c, True) for c in characters]),
        acts=g.acts, endings_lo=g.endings[0], endings_hi=g.endings[1], depth_lo=g.depth[0], depth_hi=g.depth[1],
        knowledge=deps.kb_text("full"))
    t = await deps.llm.call("strong", StoryTreatment, msgs, node="characters.treatment", prompt_version=v,
                            temperature=0.8, fake_ctx={"title": brief.title, "characters": [c.name for c in characters]})
    text = t.text.strip()[:TREATMENT_MAX]
    await deps.store.save_treatment(deps.story_id, text, "ai")
    await deps.emit(TreatmentReady, text=text)
    return text


async def cast_production(state: dict, config: RunnableConfig) -> dict:
    """写角色、画头像、写文字版故事，按依赖同时进行（LangGraph 的 Send 要等同一轮全部完成才进下一步，所以在一个节点里自己调度）：
    - 每个角色写好就存库、推送，并马上开始画他的头像（不用等其他角色写完）；
    - 全部角色写好后整理重名和关系，然后写文字版故事，和还没画完的头像同时进行。
    """
    deps = deps_of(config)
    brief: StoryBrief = state["brief"]
    plan: CastPlan = state["plan"]
    key_ids = {s.slot_key: new_uuid() for s in plan.slots}
    avatars: list[asyncio.Task] = []

    async def one(i: int, slot) -> CharacterProfile:
        p = await write_character(deps, brief, plan, slot, i)
        p.name = (p.name or slot.slot_key)[:20]
        p.role = (p.role or "角色")[:20]
        p.relationships = [r for r in p.relationships if r.target in key_ids and r.target != p.key]
        saved = (await deps.store.insert_characters(deps.story_id, [p], key_ids=key_ids))[0]
        await deps.emit(CharacterAdded, character=saved)
        avatars.append(asyncio.create_task(avatar_task(deps, brief, saved)))
        return saved

    writers = [asyncio.create_task(one(i, s)) for i, s in enumerate(plan.slots)]
    try:
        saved = await asyncio.gather(*writers)
    except BaseException:
        for t in writers + avatars:
            t.cancel()
        raise
    saved = sorted(saved, key=lambda c: c.sort_order)[: Limits.CHARACTERS_MAX]
    # 重名时加后缀（并行写的角色互相看不到对方的名字）
    seen: set[str] = set()
    for i, c in enumerate(saved):
        if c.name in seen:
            saved[i] = await deps.store.update_character(c.id, {"name": f"{c.name}·{c.key}"[:20]}, only_empty=False)
            await deps.emit(CharacterUpdated, character=saved[i])
        seen.add(saved[i].name)
    treatment = asyncio.create_task(_treatment_safe(deps, brief, saved, avatars))
    try:
        await asyncio.gather(*avatars, treatment)
    except BaseException:
        for t in avatars + [treatment]:
            t.cancel()
        raise
    return {"characters": saved}


async def _treatment_safe(deps: EngineDeps, brief: StoryBrief, characters: list[CharacterProfile],
                          avatars: list[asyncio.Task] | None = None) -> None:
    """文字版故事写失败不影响角色（作者可以在角色页点"重新生成"）；额度用完照样停下整个任务。"""
    try:
        await write_treatment(deps, brief, characters)
        left = sum(1 for t in (avatars or []) if not t.done())
        if left:  # 故事写好了，头像还在画：进度提示跟着变
            await deps.progress("avatars", f"文字版故事已写好，还有 {left} 张头像在画")
    except QuotaExceeded:
        raise
    except Exception as e:  # noqa: BLE001
        log.warning("treatment failed: %s", e)
        await deps.emit(JobError, code="treatment_failed", message=f"文字版故事没能写成，可以在角色页重新生成：{e}")


async def avatar_task(deps: EngineDeps, brief: StoryBrief, c: CharacterProfile) -> bool:
    await deps.check_cancelled()
    return await generate_avatar(deps, brief, c)


def fan_out_avatars(state: dict) -> list[Send]:
    return [Send("avatar_generator", {"brief": state["brief"], "character": c}) for c in state.get("characters", [])]


def avatar_prompt(brief: StoryBrief, c: CharacterProfile) -> str:
    # 人物（名字 + 性别、年龄、族裔）放在最前面：只写地点时，模型会按地点猜人种（例如柏林 → 欧洲人）
    return (f"人物：{person_line(c)}，身份是{c.role}。{brief.art_style.description}。角色肖像，半身像，人物居中，"
            f"面向镜头略侧，表情自然，背景是与故事相关的柔和虚化环境（{brief.setting.place}）。画面中不要出现任何文字。")


async def generate_avatar(deps: EngineDeps, brief: StoryBrief, c: CharacterProfile) -> bool:
    prompt = avatar_prompt(brief, c)
    negative = "、".join(x for x in (brief.art_style.negative, identity_negative([c])) if x)
    t0 = time.perf_counter()
    try:
        async with deps.image_sem:
            res = await deps.images.generate(prompt, negative=negative, seed=seed_of(c.id or c.key), aspect="3:4")
    except QuotaExceeded:
        raise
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
