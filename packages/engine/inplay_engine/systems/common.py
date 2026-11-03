"""各系统共用的小工具：给提示词用的精简上下文、图片种子、参考图。"""
from __future__ import annotations

import hashlib
import json
import logging
import re
from dataclasses import dataclass

from ..contracts import CharacterProfile, StoryBrief, StoryGraph
from ..deps import EngineDeps
from ..tools.image import to_data_url

log = logging.getLogger("inplay.engine")


class RejectedIdea(Exception):
    """safety_gate 拒绝了这个想法。"""

    def __init__(self, reasons: list[str]):
        super().__init__("；".join(reasons) or "这个想法不适合公开发布")
        self.reasons = reasons


# 外貌描述开头的身份头："男｜26 岁｜中国人，东亚面孔"（角色设计提示词要求必须写；作者手写的可能没有）
_HEAD = re.compile(r"^\s*([男女]性?|其他)\s*[｜|]\s*([^｜|]{1,12}?)\s*[｜|]\s*")
_CJK = re.compile(r"[一-鿿]")
_EAST_ASIAN = ("中国", "华", "东亚", "日本", "韩国", "朝鲜", "台湾", "香港", "新加坡", "亚洲")


@dataclass
class Identity:
    gender: str = ""
    age: str = ""
    ethnicity: str = ""
    rest: str = ""  # 去掉身份头之后的外貌描述

    def text(self) -> str:
        return "，".join(x for x in (self.gender, self.age, self.ethnicity) if x)

    @property
    def east_asian(self) -> bool:
        return any(k in self.ethnicity for k in _EAST_ASIAN)


def identity_of(c: CharacterProfile) -> Identity:
    """角色的性别、年龄、族裔：优先读外貌描述开头的身份头；没有身份头时按名字兜底
    （名字里有中文字 = 华人、东亚面孔），性别没法从名字可靠推断，就留空。"""
    appearance = (c.appearance or "").strip()
    m = _HEAD.match(appearance)
    if m:
        gender = {"男性": "男", "女性": "女"}.get(m.group(1), m.group(1))
        tail = appearance[m.end():]
        # 族裔到第一个句号为止；没有句号（或太长）就只取第一个逗号前的部分
        cut = min((i for i in (tail.find("。"), tail.find("；"), tail.find(";")) if i >= 0), default=-1)
        if not 0 <= cut <= 30:
            cut = tail.find("，") if 0 <= tail.find("，") <= 30 else min(len(tail), 30)
        return Identity(gender, m.group(2).strip(), tail[:cut].strip(), tail[cut:].strip(" ，,。；;"))
    ethnicity = "华人，东亚面孔，黑发" if _CJK.search(c.name or "") else ""
    return Identity(ethnicity=ethnicity, rest=appearance)


def person_line(c: CharacterProfile) -> str:
    """生图提示词里的人物描述：名字和身份放在最前面（模型最看重开头），再接其余外貌。"""
    ident = identity_of(c)
    head = f"{c.name}（{ident.text()}）" if ident.text() else c.name
    return "，".join(x for x in (head, ident.rest or c.role) if x)


def identity_negative(chars: list[CharacterProfile]) -> str:
    """画面里有华人 / 东亚角色时，避免被画成欧美面孔。"""
    return "欧美面孔、金发、蓝眼睛" if any(identity_of(c).east_asian for c in chars) else ""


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
            if aid not in deps.ref_cache:  # 画面任务里每个场景都要用头像：同一个任务只读一次数据库
                deps.ref_cache[aid] = await deps.assets.load_image(aid)
            ct, data = deps.ref_cache[aid]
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
