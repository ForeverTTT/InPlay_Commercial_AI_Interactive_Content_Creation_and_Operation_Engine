"""① 意图理解系统的节点（Agent 架构方案第 3 节）。P0：intent_parser → safety_gate → brief_composer。"""
from __future__ import annotations

import hashlib

from langchain_core.runnables import RunnableConfig

from ...contracts import BriefReady, IntentDraft, Limits, SafetyFlags, StoryBrief, TargetShape
from ...deps import deps_of
from ..common import dumps


async def intent_parser(state: dict, config: RunnableConfig) -> dict:
    deps = deps_of(config)
    await deps.check_cancelled()
    await deps.progress("intent", "正在理解你的想法")
    msgs, v = deps.prompts.render("intent.parser", idea=state["idea"])
    draft = await deps.llm.call("mid", IntentDraft, msgs, node="intent.parser", prompt_version=v, temperature=0.3,
                                fake_ctx={"idea": state["idea"]})
    return {"draft": draft}


async def safety_gate(state: dict, config: RunnableConfig) -> dict:
    deps = deps_of(config)
    res = await deps.moderation.check([state["idea"]])
    return {"rejected": None if res.ok else SafetyFlags(allowed=False, reasons=res.reasons)}


def _clean(brief: StoryBrief) -> StoryBrief:
    cands = [t.strip()[: Limits.TITLE_MAX] for t in brief.title_candidates if t and t.strip()]
    if not cands:
        cands = [brief.title.strip()[: Limits.TITLE_MAX] or "无名的故事"]
    brief.title_candidates = cands[:3]
    brief.title = (brief.title or cands[0]).strip()[: Limits.TITLE_MAX]
    brief.logline = brief.logline.strip()[: Limits.LOGLINE_MAX]
    brief.target_shape = TargetShape()
    brief.safety = SafetyFlags(allowed=True)
    if not brief.art_style.palette:
        brief.art_style.palette = ["#1E2A38", "#C8A464", "#6FA8A8"]
    return brief


async def brief_composer(state: dict, config: RunnableConfig) -> dict:
    deps = deps_of(config)
    await deps.check_cancelled()
    await deps.progress("intent", "故事设定正在成形")
    msgs, v = deps.prompts.render("intent.composer", idea=state["idea"], draft=dumps(state["draft"]))
    brief = await deps.llm.call("strong", StoryBrief, msgs, node="intent.composer", prompt_version=v, temperature=0.6,
                                fake_ctx={"idea": state["idea"]})
    brief = _clean(brief)
    version = await deps.store.save_brief(deps.story_id, brief, "ai")
    await deps.emit(BriefReady, brief=brief)
    return {"brief": brief, "brief_version": version}


def brief_hash(brief: StoryBrief) -> str:
    return hashlib.sha1(brief.model_dump_json().encode()).hexdigest()[:16]
