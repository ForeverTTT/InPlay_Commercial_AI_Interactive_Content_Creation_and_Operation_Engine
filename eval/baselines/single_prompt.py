"""baseline (b)：单个提示词让大模型直接写出整个互动故事（项目思路第 17 节）。

没有意图理解、角色锁定、分幕构建、结构校验和修复、逐场景写作——一次调用拿到全部节点和选项，
再用同一套 graph_rules 和指标打分，和完整系统对比"结构正确率"等。
"""
from __future__ import annotations

from inplay_engine.contracts import CharacterProfile, DialogueLine, GraphEdge, GraphNode, StoryGraph
from inplay_engine.llm import StructuredCaller
from inplay_engine.testing import new_id
from pydantic import BaseModel, Field

PROMPT = """你是互动故事作者。根据用户的一句话想法，写一个分支互动故事（中文）。
要求：12–20 个场景节点，3–5 个结局，每个非结局节点有 2–4 个选项，从起点到结局 4–7 步；
每个节点写一段场景描述和几句对白；对白的说话人必须是你在 characters 里列出的角色名，或者留空表示旁白。"""


class BLine(BaseModel):
    speaker: str | None = None
    text: str


class BNode(BaseModel):
    key: str = Field(description="节点的唯一短 id，例如 n1")
    title: str
    narration: str = ""
    lines: list[BLine] = Field(default_factory=list)
    is_start: bool = False
    is_ending: bool = False
    ending_type: str | None = Field(default=None, description="good / neutral / bad，只有结局填")


class BEdge(BaseModel):
    from_key: str
    to_key: str
    label: str


class BCharacter(BaseModel):
    name: str
    role: str = ""


class BaselineStory(BaseModel):
    title: str
    characters: list[BCharacter]
    nodes: list[BNode]
    edges: list[BEdge]


def _fake_story(idea: str) -> BaselineStory:
    """fake 模式下的固定输出（只为让脚本能离线跑通；不代表真实 baseline 的表现）。"""
    keys = [f"n{i}" for i in range(1, 9)]
    nodes = [BNode(key=k, title=f"场景 {i + 1}", narration=f"{idea[:12]}……", is_start=i == 0,
                   is_ending=i >= 6, ending_type="good" if i == 6 else ("bad" if i == 7 else None)) for i, k in enumerate(keys)]
    edges = [BEdge(from_key=a, to_key=b, label="继续") for a, b in
             [("n1", "n2"), ("n1", "n3"), ("n2", "n4"), ("n3", "n4"), ("n4", "n5"), ("n5", "n7"), ("n5", "n8"), ("n2", "n6")]]
    return BaselineStory(title=idea[:10], characters=[BCharacter(name="主角")], nodes=nodes, edges=edges)


async def generate(caller: StructuredCaller, idea: str, fake: bool) -> tuple[StoryGraph, list[CharacterProfile]]:
    if fake:
        story = _fake_story(idea)
    else:
        msgs = [{"role": "system", "content": PROMPT}, {"role": "user", "content": f"想法：{idea}"}]
        story = await caller.call("strong", BaselineStory, msgs, node="baseline.single_prompt", prompt_version="v1",
                                  temperature=0.8, max_retries=1)
    chars = [CharacterProfile(id=new_id(), key=f"c{i}", name=c.name, role=c.role or "角色") for i, c in enumerate(story.characters)]
    by_name = {c.name: c.id for c in chars}
    ids = {n.key: new_id() for n in story.nodes}
    nodes = []
    for n in story.nodes:
        lines = [DialogueLine(speaker=by_name.get(l.speaker or "", l.speaker or None), text=l.text[:120]) for l in n.lines[:12]]
        et = n.ending_type if n.ending_type in ("good", "neutral", "bad") else ("neutral" if n.is_ending else None)
        nodes.append(GraphNode(id=ids[n.key], key=n.key, title=n.title[:30], narration=n.narration[:600], lines=lines,
                               character_ids=sorted({l.speaker for l in lines if l.speaker in by_name.values()}),
                               is_start=n.is_start, is_ending=n.is_ending, ending_type=et if n.is_ending else None,
                               content_status="ready" if (n.narration or n.lines) else "empty"))
    edges = [GraphEdge(id=new_id(), key=f"e{i}", from_node=ids[e.from_key], to_node=ids[e.to_key], label=e.label[:40])
             for i, e in enumerate(story.edges) if e.from_key in ids and e.to_key in ids]
    return StoryGraph(story_id="baseline", nodes=nodes, edges=edges), chars
