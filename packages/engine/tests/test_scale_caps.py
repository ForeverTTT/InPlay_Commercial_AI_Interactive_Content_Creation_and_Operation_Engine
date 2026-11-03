"""场景数量的硬性限制：设置自洽、每幕名额合计在范围内、超出时按幕裁剪和最终裁剪，生成结束时一定不超过上限。"""
import itertools

import pytest

from inplay_engine.contracts import GenerationSettings, GraphEdge, GraphNode, GraphPatch, StoryGraph
from inplay_engine.orchestrator.runs import RUNS
from inplay_engine.systems.story.nodes.architecture import mechanical_ops, trim_ops
from inplay_engine.testing import MemoryStoryStore, memory_deps
from inplay_engine.tools import graph_rules
from inplay_engine.tools.patch import apply_patch


def test_plan_always_fits_author_range():
    for lo, hi, e_lo, e_hi, acts in itertools.product(range(8, 25, 2), range(8, 25, 3), (2, 3), (3, 5, 6), (2, 3, 4)):
        if lo > hi:
            continue
        g = GenerationSettings(scenes=[lo, hi], endings=[e_lo, e_hi], acts=acts)
        plan = g.planned_per_act()
        assert g.scenes == [lo, hi], "作者的场景范围是硬上限，不能被改大"
        assert g.scenes[0] <= sum(plan) <= g.scenes[1], (lo, hi, e_lo, e_hi, acts, plan)
        assert all(p >= g.act_floor(i) for i, p in enumerate(plan))
        assert plan[-1] >= g.endings[1] + 1


def _wide_graph() -> StoryGraph:
    """起点 → 4 个 → 4 个 → 6 个结局，共 15 个节点。"""
    n = lambda k, **kw: GraphNode(id=k, key=k, title=k, **kw)
    e = lambda a, b: GraphEdge(id=f"{a}-{b}", key=f"{a}-{b}", from_node=a, to_node=b, label="走")
    layer1, layer2 = [f"n{i}" for i in range(2, 6)], [f"n{i}" for i in range(6, 10)]
    ends = [("e1", "good"), ("e2", "bad"), ("e3", "neutral"), ("e4", "good"), ("e5", "bad"), ("e6", "neutral")]
    nodes = [n("n1", is_start=True)] + [n(k, act_ref="act2") for k in layer1] + [n(k, act_ref="act3") for k in layer2]
    nodes += [n(k, is_ending=True, ending_type=t, act_ref="act3") for k, t in ends]
    edges = [e("n1", k) for k in layer1[:3]] + [e("n1", layer1[3])]
    edges += [e(a, b) for a, b in zip(layer1, layer2)] + [e(a, b) for a, b in zip(layer1, layer2[1:] + layer2[:1])]
    edges += [e(a, ends[i % 6][0]) for i, a in enumerate(layer2)] + [e(a, ends[(i + 3) % 6][0]) for i, a in enumerate(layer2)]
    return StoryGraph(story_id="t", nodes=nodes, edges=edges)


def test_trim_to_cap_keeps_a_valid_graph():
    g = _wide_graph()
    ids = itertools.count()
    assert len(g.nodes) == 15
    for _ in range(3):
        ops = trim_ops(g, cap=10, endings_max=3) + mechanical_ops(g)
        if not ops:
            break
        g, _ = apply_patch(g, GraphPatch(ops=ops), {}, new_id=lambda: f"x{next(ids)}")
    endings = [n for n in g.nodes if n.is_ending]
    assert len(g.nodes) <= 10 and len(endings) <= 3
    assert {n.ending_type for n in endings} >= {"good", "bad"}  # 合并结局时好、坏两种都保留
    errors = [i for i in graph_rules.validate(g, [], "full").issues if i.severity == "error"]
    assert not errors, errors


def test_strict_scale_is_error_only_for_generation():
    g = _wide_graph()
    s = GenerationSettings(scenes=[8, 10], endings=[2, 3])
    loose = graph_rules.validate(g, [], "full", settings=s)
    strict = graph_rules.validate(g, [], "full", settings=s, strict_scale=True)
    assert {i.code for i in loose.issues if i.severity == "warn"} >= {"node_count_range", "ending_count_range"}
    assert {i.code for i in strict.issues if i.severity == "error"} >= {"node_count_range", "ending_count_range"}


@pytest.mark.parametrize("scenes,endings", [([8, 9], [2, 2]), ([8, 10], [2, 3]), ([10, 11], [2, 3])])
async def test_generated_storyline_never_exceeds_cap(scenes, endings):
    """假模型每幕都按固定规模出图（合计 12 个、3 个结局），比作者的上限多：生成结束时必须裁到上限以内。"""
    store = MemoryStoryStore(idea="一个刚入职的银行柜员第一次独自接待要汇出全部积蓄的老人")
    store.generation = GenerationSettings(scenes=scenes, endings=endings, acts=3)
    deps = memory_deps(store)
    await RUNS["intent_characters"](deps, {})
    store.locked = True
    await RUNS["storyline"](deps, {})
    endings_now = [n for n in store.graph.nodes if n.is_ending]
    assert len(store.graph.nodes) <= scenes[1]
    assert len(endings_now) <= endings[1]
    report = graph_rules.validate(store.graph, list(store.characters), "full", settings=store.generation, strict_scale=True)
    assert report.ok, report.issues
    assert all(n.content_status == "ready" for n in store.graph.nodes)
