"""图规则的共享用例测试（AC-M2-01、AC-M2-02、AC-M2-03、AC-M2-04）。"""
import json
import time
from pathlib import Path

import pytest
from inplay_engine.contracts import StoryGraph
from inplay_engine.tools import graph_rules

FIXTURES = Path(__file__).resolve().parents[2] / "story-schema" / "fixtures" / "graphs"
CASES = sorted(FIXTURES.glob("*.json"))


def test_fixtures_exist():
    assert len(CASES) >= 20


@pytest.mark.parametrize("path", CASES, ids=[p.stem for p in CASES])
def test_fixture(path):
    case = json.loads(path.read_text(encoding="utf-8"))
    graph = StoryGraph.model_validate(case["graph"])
    report = graph_rules.validate(graph, case["characters"], case["mode"])
    got = sorted((i.code, i.severity, i.target or "") for i in report.issues)
    exp = sorted((e["code"], e["severity"], e["target"] or "") for e in case["expected"])
    assert got == exp
    assert report.ok == (not any(e["severity"] == "error" for e in case["expected"]))
    for issue in report.issues:  # AC-M2-04：中文提示
        assert any("一" <= ch <= "鿿" for ch in issue.message)


def test_would_create_cycle():
    case = json.loads((FIXTURES / "valid_minimal.json").read_text(encoding="utf-8"))
    g = StoryGraph.model_validate(case["graph"])
    assert graph_rules.would_create_cycle(g, "n7", "n1")
    assert graph_rules.would_create_cycle(g, "n4", "n4")
    assert graph_rules.would_create_cycle(g, "e1", "n2")
    assert not graph_rules.would_create_cycle(g, "n1", "n9")


def test_speed():
    """AC-M2-02：20 节点 40 条边 < 10ms。"""
    case = json.loads((FIXTURES / "too_many_nodes.json").read_text(encoding="utf-8"))
    g = StoryGraph.model_validate(case["graph"])
    t = time.perf_counter()
    for _ in range(20):
        graph_rules.validate(g, case["characters"], "publish")
    assert (time.perf_counter() - t) / 20 < 0.01


def test_validate_benchmark_20_nodes_40_edges():
    """AC-M2-02：20 节点、40 条边的图，校验 < 10ms。"""
    import time

    from inplay_engine.contracts import GraphEdge, GraphNode, StoryGraph
    from inplay_engine.tools import graph_rules

    nodes = [GraphNode(id=f"n{i}", key=f"n{i}", title=f"节点{i}", is_start=i == 0, is_ending=i >= 16,
                       ending_type="good" if i >= 16 else None, content_status="ready") for i in range(20)]
    edges = []
    for i in range(16):
        for d in (1, 2, 3):
            j = min(19, i + d + (i % 3))
            if j != i and not any(e.from_node == f"n{i}" and e.to_node == f"n{j}" for e in edges) and len(edges) < 40:
                edges.append(GraphEdge(id=f"e{len(edges)}", key=f"e{len(edges)}", from_node=f"n{i}", to_node=f"n{j}", label="走"))
    g = StoryGraph(story_id="b", nodes=nodes, edges=edges)
    graph_rules.validate(g, [], "confirm")
    t = time.perf_counter()
    for _ in range(20):
        graph_rules.validate(g, [], "confirm")
    ms = (time.perf_counter() - t) * 1000 / 20
    assert ms < 10, f"{ms:.2f}ms"
