"""一致性指标（文字层面，可自动算的部分）。

- 角色数和名字是否重复、外貌是否为空（AC-M7-04）
- 节点里出场的角色是否都是锁定的角色
- 想法要求的落实（must_include 里的每一项是否在节点文字里出现）

画面里的人物和头像是否一致（1–5 分）需要两位评分人打分：run_generation.py --images 会把每个故事的头像和场景图导出到
eval/reports/<run>/images/<idea>/，评分表 ratings.csv 由评分人填写。
"""
from __future__ import annotations

from inplay_engine.contracts import CharacterProfile, StoryBrief, StoryGraph


def _grams(s: str) -> set[str]:
    """中文按相邻两字切分，英文和数字按词：作为"关键片段"。"""
    import re

    out = set(re.findall(r"[A-Za-z0-9]{2,}", s.lower()))
    for run in re.findall(r"[一-龥]+", s):
        out |= {run[i:i + 2] for i in range(len(run) - 1)} or {run}
    return out


def _covered(item: str, text: str) -> bool:
    """想法要求是否落实：要求里至少一半的关键片段在故事文字里出现（措辞不必完全一样）。"""
    g = _grams(item)
    if not g:
        return True
    low = text.lower()
    return sum(1 for x in g if x in low) / len(g) >= 0.5


def character_metrics(chars: list[CharacterProfile]) -> dict:
    names = [c.name for c in chars]
    return {
        "characters": len(chars),
        "names_unique": len(set(names)) == len(names),
        "appearance_filled": all((c.appearance or "").strip() for c in chars),
        "cast_ok": 3 <= len(chars) <= 5,
    }


def text_consistency(graph: StoryGraph, chars: list[CharacterProfile], brief: StoryBrief | None) -> dict:
    ids = {c.id for c in chars}
    used = [cid for n in graph.nodes for cid in n.character_ids]
    text = "\n".join(f"{n.title}\n{n.narration or ''}\n" + "\n".join(l.text for l in n.lines) for n in graph.nodes)
    must = list(brief.must_include) if brief and brief.must_include else []
    hit = [m for m in must if _covered(m, text)]
    return {
        "cast_in_scenes_ok": all(c in ids for c in used),
        "must_include": len(must),
        "must_include_hit": len(hit) / len(must) if must else None,
    }
