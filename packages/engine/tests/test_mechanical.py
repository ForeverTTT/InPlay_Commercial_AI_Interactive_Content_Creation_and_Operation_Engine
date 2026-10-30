"""final_check 的机械修复：只有 1 个选项的节点补一条不成环的边；结局的出边删掉；没有出边的节点变结局。"""
from inplay_engine.contracts import GraphEdge, GraphNode, GraphPatch, StoryGraph
from inplay_engine.systems.story.nodes.architecture import mechanical_ops
from inplay_engine.tools import graph_rules
from inplay_engine.tools.patch import apply_patch


def _g():
    n = lambda k, **kw: GraphNode(id=k, key=k, title=k, **kw)
    e = lambda a, b: GraphEdge(id=f"{a}{b}", key=f"{a}{b}", from_node=a, to_node=b, label="走")
    nodes = [n("s", is_start=True), n("a"), n("b"), n("c"), n("x", is_ending=True, ending_type="good"),
             n("y", is_ending=True, ending_type="bad"), n("z", is_ending=True, ending_type="neutral")]
    edges = [e("s", "a"), e("s", "b"), e("a", "c"), e("b", "c"), e("b", "y"), e("c", "x"), e("c", "z"), e("x", "a")]
    return StoryGraph(story_id="t", nodes=nodes, edges=edges)


def test_mechanical_fixes_single_choice_and_ending_out_edges():
    g = _g()
    before = {i.code for i in graph_rules.validate(g, [], "full").issues if i.severity == "error"}
    assert "out_degree_low" in before and "ending_has_out_edges" in before
    ops = mechanical_ops(g)
    g2, _ = apply_patch(g, GraphPatch(ops=ops), {}, new_id=lambda: "new")
    report = graph_rules.validate(g2, [], "full")
    assert not [i for i in report.issues if i.severity == "error"], report.issues
    out_a = [e for e in g2.edges if e.from_node == "a"]
    assert len(out_a) == 2 and not graph_rules.would_create_cycle(g2, "s", "a")


def test_single_choice_at_last_layer_links_to_another_ending():
    """最后一层的非结局节点只有一个选项、后面没有更深的节点：补一条连到另一个结局的边。"""
    n = lambda k, **kw: GraphNode(id=k, key=k, title=k, **kw)  # noqa: E731
    e = lambda a, b: GraphEdge(id=f"{a}{b}", key=f"{a}{b}", from_node=a, to_node=b, label="走")  # noqa: E731
    g = StoryGraph(story_id="t", nodes=[n("s", is_start=True), n("a"), n("b"), n("x", is_ending=True, ending_type="good"),
                                        n("y", is_ending=True, ending_type="bad")],
                   edges=[e("s", "a"), e("s", "b"), e("a", "x"), e("a", "y"), e("b", "y")])
    g2, _ = apply_patch(g, GraphPatch(ops=mechanical_ops(g)), {}, new_id=lambda: "new")
    assert sorted(x.to_node for x in g2.edges if x.from_node == "b") == ["x", "y"]
    assert not [i for i in graph_rules.validate(g2, [], "full").issues if i.severity == "error"]


def test_depth_cap_and_node_depths():
    from inplay_engine.systems.story.nodes.architecture import depth_cap, node_depths

    assert [depth_cap(i, 3) for i in range(3)] == [2, 4, 7]
    n = lambda k, **kw: GraphNode(id=k, key=k, title=k, **kw)  # noqa: E731
    e = lambda a, b: GraphEdge(id=f"{a}{b}", key=f"{a}{b}", from_node=a, to_node=b, label="走")  # noqa: E731
    g = StoryGraph(story_id="t", nodes=[n("s", is_start=True), n("a"), n("b")], edges=[e("s", "a"), e("a", "b"), e("s", "b")])
    assert node_depths(g) == {"s": (0, 0), "a": (1, 1), "b": (1, 2)}
