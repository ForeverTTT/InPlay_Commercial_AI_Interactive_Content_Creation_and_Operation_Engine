"""确定性校验（ToB 技术设计 6.1、6.2）：引文子串、原话选项、规定原文重合率、判定一致性。不调用模型。"""
from __future__ import annotations

import unicodedata

from ...contracts import KChunk

QUOTE_MIN, QUOTE_MAX = 8, 80
_PUNCT = {"，": ",", "。": ".", "；": ";", "：": ":", "！": "!", "？": "?", "（": "(", "）": ")", "“": '"', "”": '"',
          "‘": "'", "’": "'", "「": '"', "」": '"', "、": ","}


def _norm_char(ch: str) -> str:
    ch = unicodedata.normalize("NFKC", ch)
    return _PUNCT.get(ch, ch).lower()


def normalize_map(s: str) -> tuple[str, list[int]]:
    """规范化（全角半角统一、去空白、标点统一、小写），并返回每个规范化字符在原文里的位置。"""
    out, idx = [], []
    for i, ch in enumerate(s):
        if ch.isspace():
            continue
        n = _norm_char(ch)
        for c in n:
            if not c.isspace():
                out.append(c)
                idx.append(i)
    return "".join(out), idx


def normalize(s: str) -> str:
    return normalize_map(s)[0]


def verify_quote(quote: str, chunk: KChunk) -> list[int] | None:
    """quote 规范化后是段落原文的子串、长度 8–80：返回它在全文里的 [起, 止)；否则 None。"""
    q = normalize(quote or "")
    if not QUOTE_MIN <= len(q) <= QUOTE_MAX:
        return None
    text, idx = normalize_map(chunk.text)
    i = text.find(q)
    if i < 0:
        return None
    return [chunk.char_start + idx[i], chunk.char_start + idx[i + len(q) - 1] + 1]


def overlap_ratio(a: str, b: str) -> float:
    """a 的字有多少能在 b 里找到（按字计，用来判断模型给的规定是不是原文）。"""
    na, nb = normalize(a), normalize(b)
    if not na:
        return 0.0
    pool: dict[str, int] = {}
    for c in nb:
        pool[c] = pool.get(c, 0) + 1
    hit = 0
    for c in na:
        if pool.get(c, 0) > 0:
            pool[c] -= 1
            hit += 1
    return hit / len(na)


def best_sentence(rule: str | None, chunk: KChunk) -> tuple[str, list[int]]:
    """段落里和规定最接近的一句（没有规定时取第一句），作为兜底引文：一定是原文。"""
    sents: list[tuple[int, int]] = []
    start = 0
    for i, ch in enumerate(chunk.text):
        if ch in "。；！？\n":
            if chunk.text[start:i + 1].strip():
                sents.append((start, i + 1))
            start = i + 1
    if chunk.text[start:].strip():
        sents.append((start, len(chunk.text)))
    if not sents:
        sents = [(0, len(chunk.text))]

    def score(se):
        s = chunk.text[se[0]:se[1]]
        return overlap_ratio(rule, s) if rule else 0.0

    a, b = max(sents, key=score) if rule else sents[0]
    while a < b and chunk.text[a].isspace():
        a += 1
    text = chunk.text[a:b].strip()
    if len(text) > QUOTE_MAX:
        text = text[:QUOTE_MAX]
        b = a + QUOTE_MAX
    return text, [chunk.char_start + a, chunk.char_start + a + len(text)]


def rule_from_source(rule: str | None, chunks: list[KChunk], threshold: float = 0.8) -> str | None:
    """模型给的硬性规定必须能在来源段落里找到高度重合的句子，否则清空（避免模型自编规定）。"""
    if not rule:
        return None
    for c in chunks:
        sent, _ = best_sentence(rule, c)
        if overlap_ratio(rule, sent) >= threshold and overlap_ratio(sent, rule) >= threshold * 0.6:
            return rule.strip()
    return None


def fix_verdict(verdict: str, violates_rule: bool, must_rule: str | None, rationale: str) -> tuple[str, str]:
    """模型判"合规 / 中性"却又说违反了硬性规定：改成违规，理由直接用规定原文（不再调用模型）。"""
    if violates_rule and must_rule and verdict in ("compliant", "neutral"):
        return "violation", f"违反规定：{must_rule}"
    return verdict, rationale
