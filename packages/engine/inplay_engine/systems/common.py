"""各系统共用的小工具：给提示词用的精简上下文、图片种子、参考图。"""
from __future__ import annotations

import hashlib
import json
import logging

from ..contracts import CharacterProfile, StoryBrief, StoryGraph
from ..deps import EngineDeps
from ..tools.image import to_data_url

log = logging.getLogger("inplay.engine")


class RejectedIdea(Exception):
    """safety_gate 拒绝了这个想法。"""

    def __init__(self, reasons: list[str]):
        super().__init__("；".join(reasons) or "这个想法不适合公开发布")
        self.reasons = reasons


def dumps(obj) -> str:
    if hasattr(obj, "model_dump"):
        obj = obj.model_dump(mode="json")
    return json.dumps(obj, ensure_ascii=False, indent=1)


def brief_context(brief: StoryBrief) -> str:
    """context_builder：只挑需要的字段，控制 token 用量（Agent 架构方案 5.1）。"""
    return dumps({
        "title": brief.title, "logline": brief.logline, "genre": brief.genre, "purpose": brief.purpose,
        "setting": brief.setting.model_dump(), "tone": brief.tone, "themes": brief.themes,
        "must_include": brief.must_include, "must_avoid": brief.must_avoid,
    })


def character_card(c: CharacterProfile, full: bool = False) -> dict:
    d = {"id": c.id, "name": c.name, "role": c.role, "narrative_function": c.narrative_function,
         "motivation": c.motivation}
    if full:
        d.update({"personality": c.personality, "speech_style": c.speech_style, "bio": c.bio, "secret": c.secret,
                  "appearance": c.appearance})
    d["relationships"] = [{"target": r.target, "relation": r.relation} for r in c.relationships]
    return d


def seed_of(*parts: str) -> int:
    return int(hashlib.sha1("|".join(parts).encode()).hexdigest()[:8], 16)


def asset_id_of(url: str | None) -> str | None:
    if not url:
        return None
    return url.rstrip("/").rsplit("/", 1)[-1]


async def reference_images(deps: EngineDeps, chars: list[CharacterProfile], limit: int = 4) -> tuple[list[str], list[str]]:
    """出场角色的头像 → base64 data URL（我们没有公网图片地址）。返回 (data_urls, asset_ids)。"""
    urls, ids = [], []
    if not deps.flags.reference_images:
        return urls, ids
    for c in chars[:limit]:
        aid = asset_id_of(c.avatar_url)
        if not aid:
            continue
        try:
            ct, data = await deps.assets.load_image(aid)
        except Exception as e:  # noqa: BLE001  头像读不到就不用它作参考图，不影响生图
            log.warning("reference avatar %s unavailable: %s", aid, type(e).__name__)
            continue
        urls.append(to_data_url(ct, data))
        ids.append(aid)
    return urls, ids


def out_degree(graph: StoryGraph) -> dict[str, int]:
    d: dict[str, int] = {n.id: 0 for n in graph.nodes}
    for e in graph.edges:
        d[e.from_node] = d.get(e.from_node, 0) + 1
    return d


def in_degree(graph: StoryGraph) -> dict[str, int]:
    d: dict[str, int] = {n.id: 0 for n in graph.nodes}
    for e in graph.edges:
        d[e.to_node] = d.get(e.to_node, 0) + 1
    return d
