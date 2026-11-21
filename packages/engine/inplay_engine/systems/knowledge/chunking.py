"""知识库文档的解析与分层分块（ToB 技术设计 3.2、3.3）。纯函数，不调用模型。

L1 分类（# 一级标题，或"第一章""一、"开头的行）→ L2 小节（## 二级标题）→ L3 段落（空行分隔）→ 句子（只记起止）。
所有位置都以规范化后的全文（normalize_text 的结果）为准。
"""
from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass, field

MIN_CHARS, MAX_CHARS = 40, 500
NO_HEADING_SECTION = 1500  # 连 # 都没有的文件：每约 1500 字切一个"小节"

_H1 = re.compile(r"^#\s+(.+)$")
_H2 = re.compile(r"^##\s+(.+)$")
_CN_H1 = re.compile(r"^(第[一二三四五六七八九十百零〇\d]+[章部分篇]|[一二三四五六七八九十]+、)\s*(.*)$")
_LIST = re.compile(r"^\s*([-*•]|\d+[.、)）]|（[一二三四五六七八九十\d]+）|\([一二三四五六七八九十\d]+\))\s*")
_SENT_END = "。；！？!?;"


def decode(data: bytes) -> str:
    for enc in ("utf-8-sig", "gb18030"):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    return data.decode("utf-8", errors="replace")


def normalize_text(text: str) -> str:
    """去 BOM、统一换行、去行尾空白、去掉首尾空行。"""
    text = text.lstrip("﻿").replace("\r\n", "\n").replace("\r", "\n")
    return "\n".join(line.rstrip() for line in text.split("\n")).strip("\n") + "\n"


def sha256(s: str) -> str:
    return hashlib.sha256(s.encode()).hexdigest()


@dataclass
class Chunk:
    ord: int
    text: str
    char_start: int
    char_end: int
    line_start: int
    line_end: int
    sentences: list[list[int]] = field(default_factory=list)  # 句子在全文里的 [起, 止)


@dataclass
class Section:
    ord: int
    category: str  # L1 名称（没有一级标题时为空）
    heading: str  # L2 名称（没有二级标题时等于 L1 或"正文"）
    heading_path: str
    char_start: int
    char_end: int
    line_start: int
    line_end: int
    chunks: list[Chunk] = field(default_factory=list)

    @property
    def text(self) -> str:
        return "\n".join(c.text for c in self.chunks)


@dataclass
class _Para:
    start: int  # 全文中的字符位置
    end: int


def sentence_spans(text: str, offset: int) -> list[list[int]]:
    spans, start = [], 0
    for i, ch in enumerate(text):
        if ch in _SENT_END or ch == "\n":
            if text[start:i + 1].strip():
                spans.append([offset + start, offset + i + 1])
            start = i + 1
    if text[start:].strip():
        spans.append([offset + start, offset + len(text)])
    # 去掉每句开头的空白
    out = []
    for a, b in spans:
        while a < b and text[a - offset].isspace():
            a += 1
        if a < b:
            out.append([a, b])
    return out


def _line_of(line_starts: list[int], pos: int) -> int:
    lo, hi = 0, len(line_starts) - 1
    while lo < hi:
        mid = (lo + hi + 1) // 2
        if line_starts[mid] <= pos:
            lo = mid
        else:
            hi = mid - 1
    return lo + 1  # 行号从 1 开始


def _heading(line: str) -> tuple[int, str] | None:
    if m := _H2.match(line):
        return 2, m.group(1).strip()
    if m := _H1.match(line):
        return 1, m.group(1).strip()
    if m := _CN_H1.match(line.strip()):
        # "一、"开头的长句更像正文列表，不当标题
        if len(line.strip()) <= 24:
            return 1, line.strip()
    return None


def chunk_document(content: str) -> list[Section]:
    """content 必须是 normalize_text 之后的全文。"""
    lines = content.split("\n")
    line_starts, pos = [], 0
    for ln in lines:
        line_starts.append(pos)
        pos += len(ln) + 1
    has_heading = any(_heading(ln) for ln in lines)

    # 1. 逐行扫描：标题切小节，空行切段落（列表项连续行算一个段落）
    raw: list[tuple[str, str, list[_Para], int, int]] = []  # (分类, 小节, 段落, 起, 止)
    cat, sec = "", ""
    paras: list[_Para] = []
    cur: _Para | None = None
    sec_start = 0

    def flush_para():
        nonlocal cur
        if cur is not None:
            paras.append(cur)
            cur = None

    def flush_section(end: int):
        nonlocal paras
        flush_para()
        if paras:
            raw.append((cat, sec, paras, sec_start, end))
        paras = []

    for i, ln in enumerate(lines):
        start = line_starts[i]
        h = _heading(ln) if has_heading else None
        if h:
            flush_section(start)
            level, name = h
            if level == 1:
                cat, sec = name, ""
            else:
                sec = name
            sec_start = start + len(ln) + 1
            continue
        if not ln.strip():
            flush_para()
            continue
        if cur is None:
            cur = _Para(start, start + len(ln))
        else:
            cur.end = start + len(ln)
    flush_section(len(content))
    if not raw:
        return []

    # 2. 没有任何标题：按约 1500 字切成若干"小节"
    if not has_heading:
        merged: list[tuple[str, str, list[_Para], int, int]] = []
        bucket: list[_Para] = []
        for p in raw[0][2]:
            bucket.append(p)
            if bucket[-1].end - bucket[0].start >= NO_HEADING_SECTION:
                merged.append(("", "", bucket, bucket[0].start, bucket[-1].end))
                bucket = []
        if bucket:
            merged.append(("", "", bucket, bucket[0].start, bucket[-1].end))
        raw = merged

    sections: list[Section] = []
    for k, (c, s, ps, a, b) in enumerate(raw):
        ps = _merge_short(ps, content)
        chunks: list[Chunk] = []
        for p in ps:
            for (x, y) in _split_long(content, p):
                text = content[x:y]
                chunks.append(Chunk(ord=len(chunks), text=text, char_start=x, char_end=y,
                                    line_start=_line_of(line_starts, x), line_end=_line_of(line_starts, max(x, y - 1)),
                                    sentences=sentence_spans(text, x)))
        heading = s or c or ("前言" if has_heading and k == 0 else f"第 {k + 1} 部分")
        path = " › ".join(x for x in (c, s) if x) or heading
        a2 = chunks[0].char_start if chunks else a
        b2 = chunks[-1].char_end if chunks else b
        sections.append(Section(ord=k, category=c, heading=heading, heading_path=path, char_start=a2, char_end=b2,
                                line_start=_line_of(line_starts, a2), line_end=_line_of(line_starts, max(a2, b2 - 1)),
                                chunks=chunks))
    return [s for s in sections if s.chunks]


def _merge_short(ps: list[_Para], content: str) -> list[_Para]:
    """太短的段落并入下一段；最后一段太短就并入上一段。"""
    out: list[_Para] = []
    carry: _Para | None = None
    for p in ps:
        if carry is not None:
            p = _Para(carry.start, p.end)
            carry = None
        if len(content[p.start:p.end].strip()) < MIN_CHARS:
            carry = p
            continue
        out.append(p)
    if carry is not None:
        if out and out[-1].end - out[-1].start + (carry.end - carry.start) <= MAX_CHARS * 2:
            out[-1] = _Para(out[-1].start, carry.end)
        else:
            out.append(carry)
    return out


def _split_long(content: str, p: _Para) -> list[tuple[int, int]]:
    """太长的段落按句子切成不超过 MAX_CHARS 的块，相邻两块重叠一句。"""
    if p.end - p.start <= MAX_CHARS:
        return [(p.start, p.end)]
    sents = sentence_spans(content[p.start:p.end], p.start)
    out: list[tuple[int, int]] = []
    i = 0
    while i < len(sents):
        j = i
        while j + 1 < len(sents) and sents[j + 1][1] - sents[i][0] <= MAX_CHARS:
            j += 1
        out.append((sents[i][0], sents[j][1]))
        if j + 1 >= len(sents):
            break
        i = j if j > i else j + 1  # 重叠一句（只有一句时不能原地踏步）
    return out


def embed_text(heading_path: str, text: str) -> str:
    """向量化文本 = 标题路径 + "：" + 段落正文（提高检索准确度）。"""
    return f"{heading_path}：{text}" if heading_path else text
