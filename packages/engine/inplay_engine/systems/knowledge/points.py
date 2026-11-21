"""知识点总结（ToB 技术设计 3.5）："模型自己总结所有知识点供设计人选择"。

1. map（cheap 模型）：相邻小节拼成约 3–4k token 一批（同一分类优先放一起），并行提取候选知识点；
2. 代码校验：段落编号必须存在且属于给出的小节，否则丢弃；硬性规定和原文重合率不足就清空；
3. reduce（mid 模型，只发候选的标题、摘要、所在一级章节，不发原文）：归类、合并、统一命名。
"""
from __future__ import annotations

import asyncio
from dataclasses import dataclass, field

from ...contracts import CandidatePoints, KChunk, PointGroups
from ...llm import StructuredCaller
from ...tools.prompts import PromptLibrary
from .checks import rule_from_source

BATCH_CHARS = 5000  # 约 3–4k token


@dataclass
class SectionIn:
    id: str
    category: str
    heading_path: str
    chunks: list[tuple[str, str]]  # (chunk_id, text)


@dataclass
class PointOut:
    title: str
    summary: str
    kind: str
    must_rule: str | None
    category: str
    section_ids: list[str] = field(default_factory=list)
    chunk_ids: list[str] = field(default_factory=list)


def batches(sections: list[SectionIn]) -> list[list[SectionIn]]:
    out: list[list[SectionIn]] = []
    cur: list[SectionIn] = []
    size = 0
    for s in sections:
        n = sum(len(t) for _, t in s.chunks) + len(s.heading_path)
        if cur and (size + n > BATCH_CHARS or (s.category != cur[-1].category and size > BATCH_CHARS * 0.6)):
            out.append(cur)
            cur, size = [], 0
        cur.append(s)
        size += n
    if cur:
        out.append(cur)
    return out


async def _map(llm: StructuredCaller, prompts: PromptLibrary, batch: list[SectionIn]) -> list[PointOut]:
    refs: dict[str, SectionIn] = {}
    chunk_refs: dict[str, tuple[str, str]] = {}  # s1c2 → (section_id, chunk_id)
    rows = []
    for i, s in enumerate(batch, 1):
        sref = f"s{i}"
        refs[sref] = s
        rows.append(f"## {sref} {s.heading_path}")
        for j, (cid, text) in enumerate(s.chunks, 1):
            chunk_refs[f"{sref}c{j}"] = (s.id, cid)
            rows.append(f"[{sref}c{j}] {text}")
    msgs, v = prompts.render("knowledge.point_extract", sections="\n".join(rows))
    fake = [{"ref": r, "category": s.category, "heading": s.heading_path.split(" › ")[-1],
             "chunks": [{"ref": f"{r}c{j}", "text": t} for j, (_, t) in enumerate(s.chunks, 1)]}
            for r, s in refs.items()]
    out = await llm.call("cheap", CandidatePoints, msgs, node="knowledge.point_extract", prompt_version=v,
                         temperature=0.2, fake_ctx={"sections": fake})
    texts = {cid: t for s in batch for cid, t in s.chunks}
    points = []
    for c in out.points:
        sec = refs.get(c.section_ref)
        cids = [chunk_refs[r][1] for r in c.chunk_refs if r in chunk_refs
                and (sec is None or chunk_refs[r][0] == sec.id)]
        if not cids:
            continue  # 段落编号不存在：丢弃
        if sec is None:
            sec = next(s for s in batch if any(cid == x for x, _ in s.chunks for cid in cids[:1]))
        src = [KChunk(id=cid, section_id=sec.id, text=texts[cid]) for cid in cids]
        points.append(PointOut(title=c.title.strip()[:30] or sec.heading_path, summary=c.summary.strip()[:200],
                               kind=c.kind, must_rule=rule_from_source(c.must_rule, src),
                               category=sec.category or sec.heading_path.split(" › ")[0],
                               section_ids=[sec.id], chunk_ids=cids))
    return points


async def extract_points(llm: StructuredCaller, prompts: PromptLibrary, sections: list[SectionIn],
                         existing_categories: list[str] | None = None) -> tuple[list[str], list[PointOut]]:
    sections = [s for s in sections if s.chunks]
    if not sections:
        return list(existing_categories or []), []
    groups = await asyncio.gather(*[_map(llm, prompts, b) for b in batches(sections)])
    cands = [p for g in groups for p in g]
    if not cands:
        return list(existing_categories or []), []
    lines = [f"- k{i} | {p.category} | {p.title}：{p.summary}" for i, p in enumerate(cands, 1)]
    msgs, v = prompts.render("knowledge.point_reduce", candidates="\n".join(lines),
                             existing="、".join(existing_categories or []))
    fake = [{"id": f"k{i}", "title": p.title, "category": p.category} for i, p in enumerate(cands, 1)]
    red = await llm.call("mid", PointGroups, msgs, node="knowledge.point_reduce", prompt_version=v, temperature=0.2,
                         fake_ctx={"candidates": fake, "existing": existing_categories or []})
    cats = list(dict.fromkeys([*(existing_categories or []), *[c.strip() for c in red.categories if c.strip()]]))
    used: set[int] = set()
    merged: list[PointOut] = []
    for g in red.points:
        idx = [int(x[1:]) - 1 for x in g.candidate_ids if x[1:].isdigit() and 0 < int(x[1:]) <= len(cands)]
        idx = [i for i in idx if i not in used]
        if not idx:
            continue
        used.update(idx)
        parts = [cands[i] for i in idx]
        cat = g.category.strip() if g.category.strip() in cats else parts[0].category
        merged.append(PointOut(
            title=(g.title or parts[0].title).strip()[:30], summary=parts[0].summary, kind=parts[0].kind,
            must_rule=next((p.must_rule for p in parts if p.must_rule), None), category=cat,
            section_ids=list(dict.fromkeys(s for p in parts for s in p.section_ids)),
            chunk_ids=list(dict.fromkeys(c for p in parts for c in p.chunk_ids))))
    for i, p in enumerate(cands):  # 模型漏掉的候选：单独成为一个知识点
        if i not in used:
            merged.append(p)
    for p in merged:
        if p.category not in cats:
            cats.append(p.category)
    return cats, merged
