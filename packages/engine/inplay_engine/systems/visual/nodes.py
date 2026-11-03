"""④ 画面生产系统的节点（Agent 架构方案第 6 节）。

会让节点变成待重绘的修改：场景描述、出场角色、画面描述发生变化，或者是新增的节点（由 store 在写入时标记 dirty）。
"""
from __future__ import annotations

import logging
import time

from langchain_core.runnables import RunnableConfig
from langgraph.types import Send

from ...errors import QuotaExceeded
from ...contracts import CharacterBible, GraphNode, ImagePrompt, ImageReady, JobError, NodeContent, StoryBrief
from ...deps import EngineDeps, deps_of
from ...llm import usd_to_cents
from ...ports import CallRecord, ImageMeta
from ..common import identity_negative, person_line, reference_images, seed_of

log = logging.getLogger("inplay.visual")


async def select_dirty_nodes(state: dict, config: RunnableConfig) -> dict:
    deps = deps_of(config)
    graph = await deps.store.load_graph(deps.story_id)
    only = state.get("only_ids")
    targets = [n for n in graph.nodes
               if n.content_status == "ready" and (n.id in only if only else n.image_status in ("dirty", "failed", "none"))]
    targets.sort(key=lambda n: (not n.is_start, n.is_ending))  # 起点（默认封面）先画
    for n in targets:
        node = await deps.store.set_node_image(n.id, None, "rendering")
        await deps.emit(NodeContent, node=node)
    deps.render_total = len(targets)  # type: ignore[attr-defined]
    deps.render_done = 0  # type: ignore[attr-defined]
    await deps.progress("visual", "画面正在显影", 0, len(targets))
    return {"targets": [n.id for n in targets]}


def fan_out_render(state: dict):
    return [Send("render_one", {"brief": state["brief"], "characters": state["characters"], "node_id": nid})
            for nid in state.get("targets", [])]


async def prompt_builder(deps: EngineDeps, brief: StoryBrief, bible: CharacterBible, node: GraphNode) -> ImagePrompt:
    """按"场景 → 人物（外貌）→ 构图 → 光线和氛围"的顺序把画面说明拼成生图提示词（画风在 image_generator 里加在最前面）。

    以前这里每张图前要再调一次文字模型改写（约 8 秒、1300 输入 token）；场景编剧写的画面说明已经是结构化的，直接拼就够了。
    """
    chars = bible.by_id()
    vb = node.visual_brief
    present = (vb.characters_present if vb else []) or node.character_ids
    present = [c for c in present if c in chars][:4]
    parts = [f"电影场景：{node.title}"]
    if vb and vb.setting:
        parts.append(vb.setting)
    if present:
        parts.append("画面里的人物：" + "；".join(person_line(chars[c]) for c in present))
    else:
        parts.append("画面里没有人物，只有环境")
    if vb and vb.composition:
        parts.append(f"构图：{vb.composition}")
    if vb and vb.lighting:
        parts.append(f"光线：{vb.lighting}")
    if vb and vb.mood:
        parts.append(f"氛围：{vb.mood}")
    story = (node.narration or node.summary or "").strip()
    if story:
        parts.append(f"情节：{story[:120]}")
    parts.append("画面中不要出现任何文字、字幕或可读的标志")
    return ImagePrompt(prompt="。".join(p.rstrip("。") for p in parts), negative=identity_negative([chars[c] for c in present]),
                       ref_character_ids=present, aspect="16:9")


async def image_generator(deps: EngineDeps, brief: StoryBrief, bible: CharacterBible, node: GraphNode,
                          ip: ImagePrompt) -> str:
    chars = bible.by_id()
    refs, ref_ids = await reference_images(deps, [chars[c] for c in ip.ref_character_ids if c in chars])
    prompt = f"{brief.art_style.description}。{ip.prompt}"
    if refs:
        prompt += "。参考图是画面中角色的样貌，请保持人物长相、发型和服装一致。"
    negative = "、".join(x for x in (ip.negative, brief.art_style.negative, "文字、字幕、水印") if x)
    seed = seed_of(node.id)
    t0 = time.perf_counter()
    async with deps.image_sem:
        res = await deps.images.generate(prompt, negative=negative, refs=refs, seed=seed, aspect="16:9")
    cents = usd_to_cents(res.cost_usd, deps.settings.usd_cny_rate)
    await deps.store.record_call(CallRecord(deps.job_id, deps.story_id, "visual.image_generator", "image", res.model,
                                            images=1, latency_ms=int((time.perf_counter() - t0) * 1000),
                                            cost_cents=cents))
    deps.ledger.add("visual.image_generator", 0, 0, 1, cents)
    aid, _ = await deps.assets.save_image(deps.story_id, "node", node.id, res.data, ImageMeta(
        prompt=prompt, ref_asset_ids=ref_ids, seed=seed, provider=res.provider, model=res.model, aspect="16:9",
        cost_cents=cents))
    return aid


async def render_node(deps: EngineDeps, brief: StoryBrief, bible: CharacterBible, node_id: str) -> bool:
    graph = await deps.store.load_graph(deps.story_id)
    node = next((n for n in graph.nodes if n.id == node_id), None)
    if node is None:
        return False
    try:
        ip = await prompt_builder(deps, brief, bible, node)
        aid = await image_generator(deps, brief, bible, node, ip)
    except QuotaExceeded:
        raise
    except Exception as e:
        log.warning("render failed for %s: %s", node_id, e)
        if any(n.id == node_id for n in (await deps.store.load_graph(deps.story_id)).nodes):
            n2 = await deps.store.set_node_image(node_id, None, "failed")
            await deps.emit(NodeContent, node=n2)
            await deps.emit(JobError, code="image_failed", message=f"「{node.title}」的画面没能画成：{e}", target=node_id)
        return False
    if not any(n.id == node_id for n in (await deps.store.load_graph(deps.story_id)).nodes):
        return False  # 画的过程中节点被删掉了
    n2 = await deps.store.set_node_image(node_id, aid, "ready")
    await deps.emit(ImageReady, id=node_id, url=n2.image_url)
    await deps.emit(NodeContent, node=n2)
    return True


async def render_one(state: dict, config: RunnableConfig) -> dict:
    deps = deps_of(config)
    await deps.check_cancelled()
    ok = await render_node(deps, state["brief"], state["characters"], state["node_id"])
    deps.render_done = getattr(deps, "render_done", 0) + 1  # type: ignore[attr-defined]
    await deps.progress("visual", "画面正在显影", deps.render_done, getattr(deps, "render_total", 0))
    return {"done": [state["node_id"]] if ok else [], "failed": [] if ok else [state["node_id"]]}
