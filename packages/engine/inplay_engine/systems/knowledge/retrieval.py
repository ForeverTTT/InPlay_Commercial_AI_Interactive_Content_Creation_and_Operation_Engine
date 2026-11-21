"""场景写作的检索（ToB 技术设计第 4 节）：范围限定 + 混合打分 + 小块找、大块用。

- 候选 = 本节点知识点的来源小节里的全部段落（不跨到别的知识点，也不检索整个知识库）；
- score = 0.8 × 余弦相似度 + 0.2 × 关键词三元组相似度；取前 3，余弦 < 0.25 的丢掉，
  每个知识点的代表段落（chunk_ids 第一个）一定保留；
- 小节总长 ≤ 600 字时直接给整个小节；合计上限约 1.5k token（按字数估算），超出按分数从低到高丢弃。
"""
from __future__ import annotations

import re
from dataclasses import dataclass

from ...contracts import KChunk, KPoint, StoryKnowledge
from ...llm.embed import cosine

TOP_K = 3
MIN_COS = 0.25
WHOLE_SECTION = 600
BUDGET_CHARS = 2200  # 约 1.5k token

_KEYWORD = re.compile(r"\d+(?:\.\d+)?\s*(?:元|万元|个工作日|工作日|天|日|小时|%|人|次|笔)?|[A-Za-z]{2,}")


def keywords(*texts: str | None) -> str:
    out: list[str] = []
    for t in texts:
        out += [m.group(0) for m in _KEYWORD.finditer(t or "") if m.group(0).strip()]
    return " ".join(dict.fromkeys(out))


def _grams(s: str) -> set[str]:
    s = "".join(s.split())
    return {s[i:i + 3] for i in range(max(0, len(s) - 2))} or ({s} if s else set())


def trigram_sim(a: str, b: str) -> float:
    ga, gb = _grams(a), _grams(b)
    if not ga or not gb:
        return 0.0
    return len(ga & gb) / len(ga | gb)


@dataclass
class Evidence:
    """给场景写作的原文：label（c1、c2……）→ 段落；text 是带编号和行号的上下文。"""
    labels: dict[str, KChunk]
    text: str


def candidates(knowledge: StoryKnowledge, points: list[KPoint]) -> list[KChunk]:
    secs = {s for p in points for s in p.section_ids}
    ids = {c for p in points for c in p.chunk_ids}
    return [c for c in knowledge.chunks.values() if c.section_id in secs or c.id in ids]


def retrieve(knowledge: StoryKnowledge, points: list[KPoint], query_vec: list[float] | None, query: str) -> Evidence:
    if not points:
        return Evidence({}, "")
    cands = candidates(knowledge, points)
    kw = keywords(query, *[p.must_rule for p in points]) or query
    scored = []
    for c in cands:
        cos = cosine(query_vec, c.embedding)
        scored.append((0.8 * cos + 0.2 * trigram_sim(kw, c.text), cos, c))
    scored.sort(key=lambda x: -x[0])
    reps = [knowledge.chunks[p.chunk_ids[0]] for p in points if p.chunk_ids and p.chunk_ids[0] in knowledge.chunks]
    chosen: list[tuple[float, KChunk]] = [(10.0, c) for c in {c.id: c for c in reps}.values()]  # 代表段落无论分数都保留
    for score, cos, c in scored:
        if len([x for x in chosen if x[0] < 10]) >= TOP_K:
            break
        if cos < MIN_COS or any(c.id == x[1].id for x in chosen):
            continue
        chosen.append((score, c))
    # 小块找、大块用：小节不长就给整个小节（同小节的其他段落以同样的分数加入）
    by_sec: dict[str, list[KChunk]] = {}
    for c in knowledge.chunks.values():
        by_sec.setdefault(c.section_id, []).append(c)
    expanded: list[tuple[float, KChunk]] = []
    for score, c in sorted(chosen, key=lambda x: -x[0]):
        sib = sorted(by_sec.get(c.section_id, [c]), key=lambda x: x.char_start)
        group = sib if sum(len(x.text) for x in sib) <= WHOLE_SECTION else [c]
        for x in group:
            if not any(x.id == y.id for _, y in expanded):
                expanded.append((score, x))
    # 合计上限：按分数从低到高丢弃（代表段落最后才丢）
    while len(expanded) > 1 and sum(len(c.text) for _, c in expanded) > BUDGET_CHARS:
        expanded.remove(min(expanded, key=lambda x: x[0]))
    expanded.sort(key=lambda x: (x[1].doc_title, x[1].char_start))
    labels: dict[str, KChunk] = {}
    rows = []
    for i, (_, c) in enumerate(expanded, 1):
        label = f"c{i}"
        labels[label] = c
        lines = f"L{c.line_start}" if c.line_start == c.line_end else f"L{c.line_start}–L{c.line_end}"
        rows.append(f"[{label} | {c.heading_path} | {lines}]\n{c.text}")
    return Evidence(labels, "\n\n".join(rows))
