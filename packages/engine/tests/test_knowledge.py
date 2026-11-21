"""知识库模式（ToB 技术设计第 13 节引擎部分）：分块、校验、检索、知识点提取、全流程（假模型 + 内存存储）。"""
from pathlib import Path

import pytest
from inplay_engine.contracts import KChunk, KPoint, StoryKnowledge
from inplay_engine.llm import LLMRouter, LLMSettings, StructuredCaller
from inplay_engine.llm.embed import Embedder, fake_vector
from inplay_engine.orchestrator.runs import RUNS
from inplay_engine.systems.knowledge.checks import best_sentence, fix_verdict, normalize, rule_from_source, verify_quote
from inplay_engine.systems.knowledge.chunking import MAX_CHARS, chunk_document, embed_text, normalize_text
from inplay_engine.systems.knowledge.points import SectionIn, extract_points
from inplay_engine.systems.knowledge.retrieval import BUDGET_CHARS, candidates, retrieve
from inplay_engine.testing import MemoryStoryStore, memory_deps, new_id
from inplay_engine.tools import graph_rules
from inplay_engine.tools.prompts import PromptLibrary

DEMO = Path(__file__).resolve().parents[3] / "doc" / "11.21更新 私有知识库" / "demo_知识库_商业行为准则.txt"


def demo_text() -> str:
    return normalize_text(DEMO.read_text(encoding="utf-8"))


# —— 分块 ——
def test_headings_and_positions():
    content = demo_text()
    secs = chunk_document(content)
    paths = [s.heading_path for s in secs]
    assert "礼品与招待 › 价值限额与申报" in paths and "供应商付款控制 › 月底关账期间" in paths
    for s in secs:
        for c in s.chunks:
            assert content[c.char_start:c.char_end] == c.text
            lines = content.split("\n")
            assert c.text.split("\n")[0] == lines[c.line_start - 1]
            for a, b in c.sentences:
                assert content[a:b].strip()


def test_chinese_headings_short_merge_and_long_split():
    long_para = "。".join(f"第{i}句规定要求员工按时完成相应的申报手续并保留记录" for i in range(40)) + "。"
    text = normalize_text(f"第一章 总则\n\n短段。\n\n这一段足够长，用来接住上面那个很短的段落，让它们合并成一个检索块，长度超过四十个字。\n\n"
                          f"一、礼品\n\n{long_para}\n")
    secs = chunk_document(text)
    assert [s.category for s in secs] == ["第一章 总则", "一、礼品"]
    assert len(secs[0].chunks) == 1 and secs[0].chunks[0].text.startswith("短段。")
    parts = secs[1].chunks
    assert len(parts) > 1 and all(len(c.text) <= MAX_CHARS for c in parts)
    # 相邻两块重叠一句
    last_sentence = text[parts[0].sentences[-1][0]:parts[0].sentences[-1][1]]
    assert parts[1].text.startswith(last_sentence)


def test_no_heading_document_falls_back():
    text = normalize_text("\n\n".join("这是一段没有任何标题的制度正文，员工必须遵守。" * 6 for _ in range(30)))
    secs = chunk_document(text)
    assert len(secs) > 1 and all(s.category == "" for s in secs)


# —— 校验 ——
def _chunk(text: str, start: int = 100) -> KChunk:
    return KChunk(id="c", section_id="s", text=text, char_start=start, char_end=start + len(text))


def test_verify_quote_width_and_space_tolerant():
    c = _chunk("单件礼品或单次招待的市场价值不超过 500 元人民币的，可以接受，但须在 5 个工作日内申报。")
    span = verify_quote("市场价值不超过500元人民币的，可以接受", c)
    assert span and c.text[span[0] - 100:span[1] - 100].startswith("市场价值")
    assert verify_quote("市场价值不超过１０００元", c) is None  # 原文没有
    assert verify_quote("可以接受", c) is None  # 太短


def test_must_rule_overlap_and_verdict_fix():
    c = _chunk("现金、购物卡、有价证券及其他现金等价物，无论金额大小，一律不得接受。")
    assert rule_from_source("现金、购物卡等现金等价物，无论金额大小，一律不得接受。", [c])
    assert rule_from_source("员工每年必须参加两次消防演练。", [c]) is None
    assert fix_verdict("compliant", True, "一律不得接受", "x") == ("violation", "违反规定：一律不得接受")
    assert fix_verdict("compliant", False, "一律不得接受", "x") == ("compliant", "x")
    text, span = best_sentence("一律不得接受", c)
    assert normalize(text) in normalize(c.text) and span[0] == 100


# —— 知识点提取与检索 ——
async def build_knowledge(select: int | None = None) -> tuple[StoryKnowledge, Embedder]:
    content = demo_text()
    secs = chunk_document(content)
    settings = LLMSettings(provider="fake", fake_latency_s=0)
    caller = StructuredCaller(LLMRouter(settings), record=_noop, job_id=None, story_id=None)
    emb = Embedder(settings)
    chunks: dict[str, KChunk] = {}
    ins = []
    for s in secs:
        sid = new_id()
        pairs = []
        for c in s.chunks:
            cid = new_id()
            pairs.append((cid, c.text))
            chunks[cid] = KChunk(id=cid, section_id=sid, text=c.text, heading_path=s.heading_path, doc_title="demo.txt",
                                 kb_name="示例银行", line_start=c.line_start, line_end=c.line_end,
                                 char_start=c.char_start, char_end=c.char_end)
        ins.append(SectionIn(id=sid, category=s.category, heading_path=s.heading_path, chunks=pairs))
    vecs = await emb.embed([embed_text(c.heading_path, c.text) for c in chunks.values()])
    for c, v in zip(chunks.values(), vecs):
        c.embedding = v
    cats, pts = await extract_points(caller, PromptLibrary(), ins)
    points = [KPoint(id=new_id(), ref=f"p{i}", title=p.title, summary=p.summary, kind=p.kind, must_rule=p.must_rule,
                     category=p.category, section_ids=p.section_ids, chunk_ids=p.chunk_ids)
              for i, p in enumerate(pts[:select] if select else pts, 1)]
    return StoryKnowledge(domain="金融合规", points=points, chunks=chunks), emb


async def _noop(_):
    return None


async def test_extract_points_validates_sources():
    kb, _ = await build_knowledge()
    cats = {p.category for p in kb.points}
    assert {"礼品与招待", "供应商付款控制"} <= cats and "" not in cats
    for p in kb.points:
        assert p.chunk_ids and all(c in kb.chunks for c in p.chunk_ids)
        if p.must_rule:
            assert normalize(p.must_rule) in normalize("".join(kb.chunks[c].text for c in p.chunk_ids))


async def test_retrieval_scope_rep_and_budget():
    kb, emb = await build_knowledge()
    p = next(x for x in kb.points if "价值限额" in x.title)
    q = "供应商送来一份贵重礼物，要不要申报"
    ev = retrieve(kb, [p], (await emb.embed([q]))[0], q)
    allowed = {c.id for c in candidates(kb, [p])}
    assert ev.labels and all(c.id in allowed for c in ev.labels.values())  # 不跨到别的知识点
    assert p.chunk_ids[0] in {c.id for c in ev.labels.values()}  # 代表段落一定在
    assert sum(len(c.text) for c in ev.labels.values()) <= BUDGET_CHARS
    assert "[c1 |" in ev.text and "L" in ev.text


async def test_embedding_cache_contract():
    emb = Embedder(LLMSettings(provider="fake"))
    a = await emb.embed(["申报礼品"])
    assert a[0] == fake_vector("申报礼品") and emb.calls == 1


# —— 结构规则 ——
async def test_knowledge_rules_positive_and_negative():
    store = MemoryStoryStore()
    from inplay_engine.contracts import GraphEdge, GraphNode, StoryGraph
    g = StoryGraph(story_id="s", nodes=[
        GraphNode(id="a", key="n1", title="起点", is_start=True, point_ids=["P"]),
        GraphNode(id="b", key="n2", title="补救"),
        GraphNode(id="good", key="e1", title="好", is_ending=True, ending_type="good"),
        GraphNode(id="bad", key="e2", title="坏", is_ending=True, ending_type="bad"),
        GraphNode(id="go", key="g1", title="出局", is_ending=True, ending_type="bad", is_gameover=True,
                  content_status="ready"),
        GraphNode(id="q", key="n3", title="填写", interaction={"kind": "input"}),
    ], edges=[
        GraphEdge(id="x1", key="x1", from_node="a", to_node="good", label="违规", assessment={"verdict": "violation", "point_id": "P"}),
        GraphEdge(id="x2", key="x2", from_node="a", to_node="b", label="合规", assessment={"verdict": "violation"}),
        GraphEdge(id="x3", key="x3", from_node="b", to_node="bad", label="继续", assessment={"verdict": "violation"}),
        GraphEdge(id="x4", key="x4", from_node="b", to_node="q", label="去填", assessment={"verdict": "violation"}),
        GraphEdge(id="x5", key="x5", from_node="q", to_node="go", label="答错", condition="fail"),
    ])
    codes = {i.code for i in graph_rules.knowledge_issues(g, ["P", "Q"])}
    assert {"violation_to_good", "escalation_no_recovery", "no_compliant_route", "gameover_no_reason",
            "point_uncovered", "input_edges"} <= codes
    # 出局结局不占结局名额
    rep = graph_rules.validate(g, [], "full", knowledge=["P"])
    assert not any(i.code == "ending_count_range" and "3 个" in i.message for i in rep.issues)
    del store


# —— 全流程 ——
async def test_full_pipeline_with_knowledge():
    kb, emb = await build_knowledge(select=6)
    store = MemoryStoryStore(idea="银行新员工在年底遇到供应商送礼、亲属供应商投标和收款账户变更的两难")
    deps = memory_deps(store)
    deps.knowledge, deps.embedder = kb, emb
    await RUNS["intent_characters"](deps, {})
    assert all(p.title in store.briefs[-1].must_include for p in kb.points)
    store.locked = True
    await RUNS["storyline"](deps, {})
    g = store.graph
    ids = [p.id for p in kb.points]
    report = graph_rules.validate(g, list(store.characters), "confirm", knowledge=ids)
    assert report.ok, [i for i in report.issues if i.severity == "error"]
    assessed = {(e.assessment or {}).get("point_id") for e in g.edges} | \
               {p for n in g.nodes if n.interaction for p in n.point_ids}
    assert set(ids) <= assessed  # 选中的知识点 100% 被考查
    for n in g.nodes:
        for c in n.citations:
            src = kb.chunks[c["chunk_id"]]
            assert normalize(c["quote"]) in normalize(src.text)  # 引文 100% 能在原文找到
    go = [n for n in g.nodes if n.is_gameover]
    assert go and all(n.ending_reason and n.ending_citation for n in go)
    inputs = [n for n in g.nodes if n.interaction]
    assert inputs and all(n.interaction["answer_rule"]["must_include"] for n in inputs)
    for n in inputs:
        assert sorted(e.condition for e in g.edges if e.from_node == n.id) == ["fail", "pass"]
    # 出局结局不计入结局名额，但计入场景上限
    assert sum(1 for n in g.nodes if n.is_ending and not n.is_gameover) <= store.generation.endings[1]
    assert len(g.nodes) <= store.generation.scenes[1]


async def test_plain_story_unchanged():
    """不挂知识库：没有任何知识库字段，提示词里也没有知识库段落。"""
    store = MemoryStoryStore(idea="一个刚到德国的留学生，第一周要办落户、开户、租房")
    deps = memory_deps(store)
    await RUNS["intent_characters"](deps, {})
    store.locked = True
    await RUNS["storyline"](deps, {})
    assert all(not n.point_ids and not n.citations and not n.is_gameover for n in store.graph.nodes)
    assert all(e.assessment is None for e in store.graph.edges)
    msgs, _ = PromptLibrary().render("story.scene_writer", brief="b", characters="[]", lines_lo=3, lines_hi=5,
                                     node="{}", present="[]", predecessors="x", out_labels="x", instruction="")
    assert "知识库模式" not in msgs[0]["content"]


@pytest.mark.parametrize("name", ["story.plot_planner", "story.graph_builder", "story.scene_writer"])
def test_prompt_versions_bumped(name):
    lib = PromptLibrary()
    env = lib._env("story")
    src = env.loader.get_source(env, name.split(".")[1] + ".j2")[0]
    assert "{% if knowledge %}" in src
