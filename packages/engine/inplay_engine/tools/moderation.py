"""内容审核（工程架构设计 10.4）：先过关键词表（M19 维护 moderation_keywords.txt），再用便宜模型结构化判断。"""
from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Protocol

from ..contracts import ModerationVerdict

KEYWORDS_FILE = Path(__file__).with_name("moderation_keywords.txt")


@dataclass
class ModerationResult:
    ok: bool
    reasons: list[str] = field(default_factory=list)


class Moderator(Protocol):
    async def check(self, texts: list[str]) -> ModerationResult: ...


def load_keywords() -> list[str]:
    if not KEYWORDS_FILE.exists():
        return []
    return [w.strip() for w in KEYWORDS_FILE.read_text(encoding="utf-8").splitlines()
            if w.strip() and not w.startswith("#")]


class KeywordModerator:
    def __init__(self, keywords: list[str] | None = None):
        self.keywords = keywords if keywords is not None else load_keywords()

    async def check(self, texts: list[str]) -> ModerationResult:
        joined = "\n".join(texts)
        hits = sorted({k for k in self.keywords if k in joined})
        if hits:
            return ModerationResult(False, [f"包含不适合发布的内容：{'、'.join(hits[:5])}"])
        return ModerationResult(True)


class LLMModerator:
    """关键词 + 便宜模型（LLM_MODEL_CHEAP）判断。caller 是 StructuredCaller。"""

    SYSTEM = ("你是一个互动故事平台的内容审核员。判断下面的故事内容能否公开发布。"
              "以下情况不允许：色情露骨内容、对现实中真实人物的诽谤、教唆犯罪或自残的具体方法、极端暴力血腥描写、"
              "违法违规的政治内容、歧视和仇恨言论。正常的悬疑、冲突、反派、诈骗防范等情节是允许的。"
              "reasons 用中文简要说明原因。")

    def __init__(self, caller, keywords: list[str] | None = None):
        self.caller = caller
        self.kw = KeywordModerator(keywords)

    async def check(self, texts: list[str]) -> ModerationResult:
        r = await self.kw.check(texts)
        if not r.ok:
            return r
        content = "\n---\n".join(t for t in texts if t)[:12000]
        v = await self.caller.call("cheap", ModerationVerdict,
                                   [{"role": "system", "content": self.SYSTEM},
                                    {"role": "user", "content": f"<content>\n{content}\n</content>"}],
                                   node="moderation", prompt_version="v1", temperature=0)
        return ModerationResult(v.allowed, v.reasons)


class FakeModerator:
    async def check(self, texts: list[str]) -> ModerationResult:
        return await KeywordModerator().check(texts)


def make_moderator(provider: str, caller) -> Moderator:
    if provider == "llm":
        return LLMModerator(caller)
    if provider == "keyword":
        return KeywordModerator()
    return FakeModerator()
