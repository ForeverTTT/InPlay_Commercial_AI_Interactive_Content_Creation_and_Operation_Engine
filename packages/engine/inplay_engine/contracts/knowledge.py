"""知识库模式的契约（ToB 技术设计第 2、5、7 节）。

- 存进草稿图的字段（Citation / Assessment / Interaction）用知识库内部 id；
- 给模型看、让模型输出的结构（K* 开头）只用短编号：知识点 p1、p2，段落 c1、c2，选项 o1、o2；
- 故事不挂知识库时，这些都不出现，所有调用的输出格式和以前完全一样。
"""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from .graph import GraphChunk, SkeletonEdge, SkeletonNode
from .plot import PlotOutline
from .scene import SceneContent

PointKind = Literal["rule", "procedure", "definition", "red_flag", "example"]
Verdict = Literal["compliant", "risky", "violation", "neutral"]
Probe = Literal["choice", "input"]
OnWrong = Literal["escalate", "gameover"]


# —— 草稿图里存的 ——
class Citation(BaseModel):
    chunk_id: str
    quote: str
    span: list[int] | None = None  # 在 kb_documents.content 里的字符起止


class Assessment(BaseModel):
    verdict: Verdict
    point_id: str | None = None
    rationale: str = ""
    chunk_id: str | None = None
    violates_rule: bool = False
    locked_by_author: bool = False


class AnswerRule(BaseModel):
    match: Literal["keywords", "exact"] = "keywords"
    must_include: list[list[str]] = Field(default_factory=list)
    must_not: list[str] = Field(default_factory=list)
    exact: str | None = None


class Interaction(BaseModel):
    kind: Literal["input"] = "input"
    prompt: str = ""
    answer_rule: AnswerRule = Field(default_factory=AnswerRule)
    locked_by_author: bool = False


# —— 生成故事时加载进内存的知识（worker 从 story_kbs 读出来）——
class KChunk(BaseModel):
    id: str
    section_id: str
    text: str
    heading_path: str = ""
    doc_title: str = ""
    kb_name: str = ""
    line_start: int = 0
    line_end: int = 0
    char_start: int = 0
    char_end: int = 0
    embedding: list[float] | None = None


class KPoint(BaseModel):
    id: str
    ref: str  # p1、p2……
    title: str
    summary: str = ""
    kind: PointKind = "rule"
    must_rule: str | None = None
    category: str = ""
    section_ids: list[str] = Field(default_factory=list)
    chunk_ids: list[str] = Field(default_factory=list)


class StoryKnowledge(BaseModel):
    domain: str = ""
    points: list[KPoint] = Field(default_factory=list)
    chunks: dict[str, KChunk] = Field(default_factory=dict)

    def by_ref(self) -> dict[str, KPoint]:
        return {p.ref: p for p in self.points}

    def by_id(self) -> dict[str, KPoint]:
        return {p.id: p for p in self.points}

    def categories(self) -> list[tuple[str, list[KPoint]]]:
        out: dict[str, list[KPoint]] = {}
        for p in self.points:
            out.setdefault(p.category or "其他", []).append(p)
        return list(out.items())

    def text(self, level: Literal["domain", "titles", "full"]) -> str:
        """给提示词的知识点清单（第 12.2 节第 2 条：按需给）。"""
        cats = self.categories()
        head = f"培训领域：{self.domain or '企业制度'}"
        if level == "domain":
            return head + "\n知识分类：" + "、".join(c for c, _ in cats)
        rows = [head]
        for c, ps in cats:
            rows.append(f"【{c}】")
            for p in ps:
                if level == "titles":
                    rows.append(f"- {p.ref} {p.title}")
                else:
                    rule = f"；硬性规定：{p.must_rule}" if p.must_rule else ""
                    rows.append(f"- {p.ref} {p.title}：{p.summary}{rule}")
        return "\n".join(rows)


# —— 模型输出用（知识库模式）——
class KnowledgePlanItem(BaseModel):
    act: str = Field(description="幕的 key，例如 act1")
    point_refs: list[str] = Field(description="这一幕考查的知识点编号，例如 p1")
    probe: Probe = Field(default="choice", description="choice = 用选项考查；input = 让玩家填写回答")
    on_wrong: OnWrong = Field(default="escalate", description="选错后：escalate = 进入更难的情节；gameover = 直接出局")


class KPlotOutline(PlotOutline):
    knowledge_plan: list[KnowledgePlanItem] = Field(default_factory=list, description="每个知识点在哪一幕、怎么考查")


class KSkeletonNode(SkeletonNode):
    point_refs: list[str] = Field(default_factory=list, description="这个节点考查的知识点编号（p1……），可以多个")
    interaction_kind: Probe = Field(default="choice", description="input = 这个节点让玩家填写回答（恰好两条出边：pass / fail）")
    is_gameover: bool = Field(default=False, description="出局结局：玩家违反硬性规定后直接出局（is_ending 也为 true）")


class KSkeletonEdge(SkeletonEdge):
    verdict_hint: Verdict | None = Field(default=None, description="这个选项的判定：compliant 合规 / risky 有风险 / violation 违规 / neutral 无关")
    point_ref: str | None = Field(default=None, description="这个选项考查的知识点编号")
    condition: Literal["pass", "fail"] | None = Field(default=None, description="只用于填写题节点的两条出边")


class KGraphChunk(GraphChunk):
    nodes: list[KSkeletonNode]
    edges: list[KSkeletonEdge] = Field(description="终点必须是本块里的节点；起点可以是之前任何块或本块的节点")


class KCitationOut(BaseModel):
    chunk: str = Field(description="段落编号，例如 c1")
    quote: str = Field(description="从这个段落原样复制的一句话或半句话，8–80 字")


class KAssessmentOut(BaseModel):
    option: str = Field(description="选项编号，例如 o1")
    verdict: Verdict
    point_ref: str | None = None
    rationale: str = Field(default="", description="一句话判定理由，引用规定")
    violates_rule: bool = Field(default=False, description="这个选项是否违反了知识点的硬性规定")
    quote_chunk: str | None = Field(default=None, description="如果这个选项的文字就是原文：原文所在的段落编号")
    quote: str | None = Field(default=None, description="和 quote_chunk 一起用：从原文原样复制的选项文字")


class KInteractionOut(BaseModel):
    prompt: str = Field(description="填写题题干：玩家要写下什么")
    match: Literal["keywords", "exact"] = "keywords"
    must_include: list[list[str]] = Field(default_factory=list, description="要点组：每组里命中任意一个词即可，组与组之间都要命中")
    must_not: list[str] = Field(default_factory=list, description="出现就判错的词")
    exact: str | None = Field(default=None, description="match = exact 时的标准答案（数字、编号）")


class KSceneContent(SceneContent):
    citations: list[KCitationOut] = Field(default_factory=list, description="这个场景依据的原文，1–3 条")
    assessments: list[KAssessmentOut] = Field(default_factory=list, description="每个选项一条判定")
    interaction: KInteractionOut | None = None
    ending_reason: str | None = Field(default=None, description="出局结局：一两句话说明为什么出局")
    ending_citation: KCitationOut | None = None


# —— 知识点提取（知识库处理）——
class CandidatePoint(BaseModel):
    title: str = Field(description="知识点标题，4–16 字")
    summary: str = Field(description="一两句话说清楚这条知识")
    kind: PointKind = "rule"
    must_rule: str | None = Field(default=None, description="原文里有明确的必须 / 不得 / 一律时，原样复制这句规定；否则为 null")
    section_ref: str = Field(description="小节编号，例如 s1")
    chunk_refs: list[str] = Field(description="依据的段落编号，例如 s1c2，至少一个")


class CandidatePoints(BaseModel):
    points: list[CandidatePoint]


class PointGroup(BaseModel):
    candidate_ids: list[str] = Field(description="合并到这个知识点的候选编号，例如 k1")
    title: str
    category: str


class PointGroups(BaseModel):
    categories: list[str]
    points: list[PointGroup]


# —— 培训报告的 AI 文字 ——
class Weakness(BaseModel):
    category: str
    point: str
    evidence: str
    diagnosis: str
    recommendation: str


class ReportText(BaseModel):
    overview: str
    weaknesses: list[Weakness] = Field(default_factory=list)
    strengths: list[str] = Field(default_factory=list)
    actions: list[str] = Field(default_factory=list)
