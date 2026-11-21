"""① 意图理解系统的节点（Agent 架构方案第 3 节）。P0：intent_parser → safety_gate → brief_composer。"""
from __future__ import annotations

import hashlib

from langchain_core.runnables import RunnableConfig

from ...contracts import BriefReady, GenerationSettings, IntentDraft, Limits, SafetyFlags, StoryBrief, TargetShape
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


def settings_text(g: GenerationSettings) -> str:
    """作者在高级设置里明确选了的要求（自动 / 默认的不写，让模型自己判断）。"""
    rows = []
    purposes = {"entertain": "娱乐", "educate": "教育", "promote": "宣传"}
    if g.purpose != "auto":
        rows.append(f"- 用途：{purposes[g.purpose]}（purpose = {g.purpose}）")
    if g.art_style:
        rows.append(f"- 画风：{g.art_style}（art_style.description 以这段为准，可以补充细节）")
    rows.append(f"- 预计游玩时长 {g.minutes[0]}–{g.minutes[1]} 分钟，大约 {g.characters[0]}–{g.characters[1]} 个角色")
    return "\n".join(rows)


def _clean(brief: StoryBrief, g: GenerationSettings | None = None) -> StoryBrief:
    cands = [t.strip()[: Limits.TITLE_MAX] for t in brief.title_candidates if t and t.strip()]
    if not cands:
        cands = [brief.title.strip()[: Limits.TITLE_MAX] or "无名的故事"]
    brief.title_candidates = cands[:3]
    brief.title = (brief.title or cands[0]).strip()[: Limits.TITLE_MAX]
    brief.logline = brief.logline.strip()[: Limits.LOGLINE_MAX]
    g = g or GenerationSettings()
    # 目标规模来自作者的生成参数（默认值等于改造前写死的值）
    brief.target_shape = TargetShape(node_count=list(g.scenes), ending_count=list(g.endings), depth=list(g.depth),
                                     minutes=list(g.minutes))
    if g.purpose != "auto":
        brief.purpose = g.purpose
    if g.art_style and g.art_style not in brief.art_style.description:
        brief.art_style.description = f"{g.art_style}，{brief.art_style.description}"[:200]
    brief.safety = SafetyFlags(allowed=True)
    if not brief.art_style.palette:
        brief.art_style.palette = ["#1E2A38", "#C8A464", "#6FA8A8"]
    return brief


async def brief_composer(state: dict, config: RunnableConfig) -> dict:
    deps = deps_of(config)
    await deps.check_cancelled()
    await deps.progress("intent", "故事设定正在成形")
    settings = settings_text(deps.generation)
    if deps.knowledge:  # 知识库模式：只给分类和知识点标题（ToB 技术设计 5.2）
        settings += ("\n- 这是企业培训故事，故事要让玩家在情境里运用下面的知识点；must_include 必须包含全部知识点标题：\n"
                     + deps.kb_text("titles"))
    msgs, v = deps.prompts.render("intent.composer", idea=state["idea"], draft=dumps(state["draft"]), settings=settings)
    brief = await deps.llm.call("strong", StoryBrief, msgs, node="intent.composer", prompt_version=v, temperature=0.6,
                                fake_ctx={"idea": state["idea"]})
    brief = _clean(brief, deps.generation)
    if deps.knowledge:
        brief.must_include = list(dict.fromkeys([*brief.must_include, *[p.title for p in deps.knowledge.points]]))
    version = await deps.store.save_brief(deps.story_id, brief, "ai")
    await deps.emit(BriefReady, brief=brief)
    return {"brief": brief, "brief_version": version}


def brief_hash(brief: StoryBrief) -> str:
    return hashlib.sha1(brief.model_dump_json().encode()).hexdigest()[:16]
