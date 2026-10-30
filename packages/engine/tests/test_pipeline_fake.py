"""用 FakeLLM + 内存存储跑通整条生成链路（引擎单元测试）。"""
import pytest
from inplay_engine.orchestrator.runs import RUNS
from inplay_engine.testing import MemoryStoryStore, memory_deps
from inplay_engine.tools import graph_rules


@pytest.fixture
def store():
    return MemoryStoryStore(idea="一个刚到德国的留学生，第一周要办落户、开户、租房，还差点遇到租房诈骗")


async def test_full_pipeline(store):
    deps = memory_deps(store)
    await RUNS["intent_characters"](deps, {})
    types = deps.events.types()
    assert types[0] == "progress" and "brief_ready" in types
    assert types.count("character_added") == 4 and types.count("avatar_ready") == 4
    assert store.stage == "characters"
    assert all(c.avatar_url for c in store.characters.values())

    store.locked = True
    await RUNS["storyline"](deps, {})
    assert store.stage == "storyline"
    g = store.graph
    assert len(g.nodes) == 12 and sum(n.is_ending for n in g.nodes) == 3
    assert all(n.content_status == "ready" for n in g.nodes)
    report = graph_rules.validate(g, list(store.characters), "confirm")
    assert report.ok, report.issues
    assert "node_added" in deps.events.types() and "node_content" in deps.events.types()

    await RUNS["visual"](deps, {})
    assert all(n.image_status == "ready" and n.image_url for n in store.graph.nodes)
    assert store.stage == "rendered"
    assert graph_rules.validate(store.graph, list(store.characters), "publish").ok


async def test_regenerate_characters_only(store):
    deps = memory_deps(store)
    await RUNS["intent_characters"](deps, {})
    n_briefs = len(store.briefs)
    await RUNS["intent_characters"](deps, {"only": "characters"})
    assert len(store.briefs) == n_briefs  # AC-M7-06：只跑 ②，brief 版本不变
    assert len(store.characters) == 4


async def test_complete_character_only_fills_empty(store):
    """AC-M7-05：续写简介只填空字段。"""
    deps = memory_deps(store)
    await RUNS["intent_characters"](deps, {})
    c = next(iter(store.characters.values()))
    store.characters[c.id] = c.model_copy(update={"bio": "", "appearance": "用户写的外貌"})
    await RUNS["complete_character"](deps, {"character_id": c.id})
    after = store.characters[c.id]
    assert after.appearance == "用户写的外貌" and after.bio


async def test_fill_node_and_cancel(store):
    deps = memory_deps(store)
    await RUNS["intent_characters"](deps, {})
    await RUNS["storyline"](deps, {})
    nid = store.graph.nodes[3].id
    before = store.graph.revision
    await RUNS["fill_node"](deps, {"node_id": nid, "instruction": "更紧张一些"})
    assert store.graph.revision > before
    store.cancelled = True  # AC-M8-07：取消后在下一个节点开始前停止
    from inplay_engine.ports import JobCancelled
    with pytest.raises(JobCancelled):
        await RUNS["storyline"](deps, {})
