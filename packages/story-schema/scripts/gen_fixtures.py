"""生成图规则的共享测试用例（工程架构设计 6.3）。

每个用例的 expected 是手写的期望结果，不是用规则代码算出来的；Python 和 TS 的测试都读这些 JSON。
运行：uv run python packages/story-schema/scripts/gen_fixtures.py
"""
import copy
import json
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "fixtures" / "graphs"
CHARS = ["c1", "c2"]


def node(nid, title=None, **kw):
    n = {
        "id": nid, "key": nid, "title": title or nid,
        "narration": "……", "lines": [{"speaker": "c1", "text": "……"}], "character_ids": ["c1"],
        "is_start": False, "is_ending": False, "ending_type": None,
        "content_status": "ready", "image_status": "ready", "image_url": f"/api/assets/{nid}",
    }
    n.update(kw)
    return n


def edge(a, b, eid=None):
    return {"id": eid or f"{a}-{b}", "key": eid or f"{a}-{b}", "from_node": a, "to_node": b, "label": f"去{b}"}


def base():
    """合法的最小图：12 个节点、3 个结局，所有路线都是 4 步。"""
    nodes = [node("n1", is_start=True)] + [node(f"n{i}") for i in range(2, 10)] + [
        node("e1", is_ending=True, ending_type="good"),
        node("e2", is_ending=True, ending_type="neutral"),
        node("e3", is_ending=True, ending_type="bad"),
    ]
    pairs = [("n1", "n2"), ("n1", "n3"), ("n2", "n4"), ("n2", "n5"), ("n3", "n5"), ("n3", "n6"),
             ("n4", "n7"), ("n4", "n8"), ("n5", "n7"), ("n5", "n8"), ("n6", "n8"), ("n6", "n9"),
             ("n7", "e1"), ("n7", "e2"), ("n8", "e2"), ("n8", "e3"), ("n9", "e1"), ("n9", "e3")]
    return {"story_id": "s1", "revision": 1, "nodes": nodes, "edges": [edge(a, b) for a, b in pairs]}


def find(g, nid):
    return next(n for n in g["nodes"] if n["id"] == nid)


def ladder(layers):
    """起点 + layers 层（每层 2 个节点，全连接）+ 3 个结局。"""
    nodes = [node("s", is_start=True)]
    edges = []
    prev = ["s"]
    for i in range(layers):
        cur = [f"l{i}a", f"l{i}b"]
        nodes += [node(c) for c in cur]
        for p in prev:
            for c in cur:
                edges.append(edge(p, c))
        prev = cur
    ends = ["e1", "e2", "e3"]
    nodes += [node(e, is_ending=True, ending_type="good") for e in ends]
    edges += [edge(prev[0], "e1"), edge(prev[0], "e2"), edge(prev[1], "e2"), edge(prev[1], "e3")]
    return {"story_id": "s1", "revision": 1, "nodes": nodes, "edges": edges}


def case(name, graph, mode, expected):
    return {"name": name, "mode": mode, "characters": CHARS, "graph": graph,
            "expected": [{"code": c, "severity": s, "target": t} for c, s, t in expected]}


cases = []
cases.append(case("valid_minimal", base(), "full", []))
cases.append(case("valid_minimal_publish", base(), "publish", []))

g = base(); g["edges"].append(edge("n7", "n4"))
cases.append(case("cycle", g, "full", [("cycle", "error", None)]))

g = base(); find(g, "n2")["is_start"] = True
cases.append(case("two_starts", g, "full", [("multi_start", "error", None)]))

g = base(); find(g, "n1")["is_start"] = False
cases.append(case("no_start", g, "full", [("no_start", "error", None)]))

g = base(); g["edges"] = [e for e in g["edges"] if e["id"] != "n9-e3"]
cases.append(case("out_degree_1", g, "full", [("out_degree_low", "error", "n9")]))

g = base(); g["edges"] += [edge("n1", "n4"), edge("n1", "n7"), edge("n1", "n9")]
cases.append(case("out_degree_5", g, "full", [("out_degree_high", "error", "n1"), ("depth_range", "warn", None)]))

g = base(); g["edges"].append(edge("e1", "e2"))
cases.append(case("ending_out", g, "full", [("ending_has_out_edges", "error", "e1")]))

g = base(); find(g, "e2")["is_ending"] = False; find(g, "e2")["ending_type"] = None
find(g, "e3")["is_ending"] = False; find(g, "e3")["ending_type"] = None
cases.append(case("one_ending", g, "full", [
    ("too_few_endings", "error", None), ("dead_end", "error", "e2"), ("dead_end", "error", "e3"),
    ("ending_count_range", "warn", None)]))

g = base(); g["nodes"].append(node("n10")); g["edges"] += [edge("n10", "e1"), edge("n10", "e2")]
cases.append(case("orphan", g, "full", [("unreachable", "error", "n10")]))

g = base(); g["nodes"].append(node("n10")); g["edges"].append(edge("n9", "n10"))
cases.append(case("dead_end", g, "full", [("dead_end", "error", "n10")]))

g = base(); g["edges"].append(edge("n1", "n2", "dup"))
cases.append(case("duplicate_edge", g, "full", [("duplicate_edge", "error", "dup")]))

g = base(); g["edges"].append(edge("n5", "n5", "loop"))
cases.append(case("self_loop", g, "full", [("self_loop", "error", "loop")]))

g = base(); find(g, "n2")["lines"] = [{"speaker": "cx", "text": "?"}]
cases.append(case("unknown_speaker", g, "full", [("unknown_speaker", "error", "n2")]))

g = base(); find(g, "n3")["character_ids"] = ["c1", "cx"]
cases.append(case("unknown_character", g, "full", [("unknown_character", "error", "n3")]))

cases.append(case("too_many_nodes", ladder(11), "full", [("node_count_range", "warn", None), ("depth_range", "warn", None)]))
cases.append(case("shallow", ladder(1), "full", [("node_count_range", "warn", None), ("depth_range", "warn", None)]))

g = base(); find(g, "n5")["content_status"] = "empty"
cases.append(case("empty_content_confirm", g, "confirm", [("empty_content", "error", "n5")]))
cases.append(case("empty_content_full_ignored", copy.deepcopy(g), "full", []))

g = base(); find(g, "n6")["image_status"] = "dirty"; find(g, "n7")["image_status"] = "none"; find(g, "n7")["image_url"] = None
cases.append(case("images_publish", g, "publish", [("image_dirty", "error", "n6"), ("missing_image", "error", "n7")]))

partial = {"story_id": "s1", "revision": 1, "nodes": [node("n1", is_start=True), node("n2"), node("n3")],
           "edges": [edge("n1", "n2")]}
cases.append(case("incremental_partial", partial, "incremental", []))
g = copy.deepcopy(partial); g["edges"].append(edge("n2", "n1"))
cases.append(case("incremental_cycle", g, "incremental", [("cycle", "error", None)]))

OUT.mkdir(parents=True, exist_ok=True)
for old in OUT.glob("*.json"):
    old.unlink()
for c in cases:
    (OUT / f"{c['name']}.json").write_text(json.dumps(c, ensure_ascii=False, indent=2), encoding="utf-8")
print(f"wrote {len(cases)} fixtures to {OUT}")
