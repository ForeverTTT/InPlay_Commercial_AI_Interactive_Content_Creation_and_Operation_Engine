"""故事地图规则（工程架构设计第 6 节）。

和前端 apps/web/lib/graph/rules.ts 是同一套规则，用 packages/story-schema/fixtures/graphs 里的共享用例测试，
输出的 (code, severity, target) 集合必须一致。
"""
from __future__ import annotations

from collections import defaultdict, deque
from collections.abc import Iterable
from typing import Literal

from ..contracts.settings import GenerationSettings
from ..contracts import Issue, Limits, StoryGraph, ValidationReport

Mode = Literal["incremental", "full", "confirm", "publish"]


def _title(nodes: dict, nid: str) -> str:
    n = nodes.get(nid)
    return n.title if n else nid


def _valid_edges(graph: StoryGraph):
    """去掉自环和重复边之后的边，用于结构计算。"""
    seen: set[tuple[str, str]] = set()
    out = []
    for e in graph.edges:
        if e.from_node == e.to_node:
            continue
        pair = (e.from_node, e.to_node)
        if pair in seen:
            continue
        seen.add(pair)
        out.append(e)
    return out


def _adjacency(graph: StoryGraph):
    succ: dict[str, list[str]] = defaultdict(list)
    for e in _valid_edges(graph):
        succ[e.from_node].append(e.to_node)
    return succ


def topo_order(graph: StoryGraph) -> tuple[list[str], set[str]]:
    """Kahn 拓扑排序。返回 (排好序的节点, 处在环上或环下游、排不出来的节点)。"""
    ids = [n.id for n in graph.nodes]
    idset = set(ids)
    indeg = {i: 0 for i in ids}
    succ: dict[str, list[str]] = defaultdict(list)
    for e in _valid_edges(graph):
        if e.from_node in idset and e.to_node in idset:
            succ[e.from_node].append(e.to_node)
            indeg[e.to_node] += 1
    q = deque(i for i in ids if indeg[i] == 0)
    order: list[str] = []
    while q:
        u = q.popleft()
        order.append(u)
        for v in succ[u]:
            indeg[v] -= 1
            if indeg[v] == 0:
                q.append(v)
    rest = idset - set(order)
    return order, rest


def would_create_cycle(graph: StoryGraph, from_node: str, to_node: str) -> bool:
    """加一条 from → to 的边会不会形成环：只要从 to 能走到 from 就会。"""
    if from_node == to_node:
        return True
    succ = _adjacency(graph)
    seen = {to_node}
    q = deque([to_node])
    while q:
        u = q.popleft()
        if u == from_node:
            return True
        for v in succ.get(u, []):
            if v not in seen:
                seen.add(v)
                q.append(v)
    return False


def reachable_from_start(graph: StoryGraph) -> set[str]:
    starts = [n.id for n in graph.nodes if n.is_start]
    if len(starts) != 1:
        return set()
    succ = _adjacency(graph)
    seen = {starts[0]}
    q = deque(starts)
    while q:
        u = q.popleft()
        for v in succ.get(u, []):
            if v not in seen:
                seen.add(v)
                q.append(v)
    return seen


def depth_range(graph: StoryGraph) -> tuple[int, int] | None:
    """起点到所有可达结局的最短 / 最长步数（边数）。图有环或没有唯一起点时返回 None。"""
    order, rest = topo_order(graph)
    if rest:
        return None
    starts = [n.id for n in graph.nodes if n.is_start]
    if len(starts) != 1:
        return None
    endings = {n.id for n in graph.nodes if n.is_ending}
    succ = _adjacency(graph)
    INF = 10**9
    short = {i: INF for i in order}
    long = {i: -INF for i in order}
    short[starts[0]] = 0
    long[starts[0]] = 0
    for u in order:
        if short[u] == INF:
            continue
        for v in succ.get(u, []):
            short[v] = min(short[v], short[u] + 1)
            long[v] = max(long[v], long[u] + 1)
    reached = [e for e in endings if short.get(e, INF) != INF]
    if not reached:
        return None
    return min(short[e] for e in reached), max(long[e] for e in reached)


def validate(graph: StoryGraph, characters: Iterable[str], mode: Mode,
             settings: GenerationSettings | None = None, strict_scale: bool = False,
             knowledge: Iterable[str] | None = None) -> ValidationReport:
    """settings：作者的生成参数，规模类警告（节点数、结局数、步数）按它的范围；不给就用默认值。错误类规则不变。

    strict_scale：AI 生成故事线时用。节点数、结局数超过上限算错误（会触发修复和硬裁剪）；
    作者手动编辑时不传，超出只是警告，不拦作者。

    knowledge：知识库模式下这个故事选中的知识点 id，加上第 6.3 节的结构规则；出局结局不占结局名额（但计入场景数）。"""
    chars = set(characters)
    nodes = {n.id: n for n in graph.nodes}
    issues: list[Issue] = []

    def add(code, target, message, severity="error"):
        issues.append(Issue(code=code, severity=severity, target=target, message=message))

    # —— 所有模式：自环、重复边、环、未知角色 ——
    seen_pairs: set[tuple[str, str]] = set()
    for e in graph.edges:
        if e.from_node == e.to_node:
            add("self_loop", e.id, f"选项「{e.label}」指回了「{_title(nodes, e.from_node)}」自己")
            continue
        pair = (e.from_node, e.to_node)
        if pair in seen_pairs:
            add("duplicate_edge", e.id,
                f"「{_title(nodes, e.from_node)}」到「{_title(nodes, e.to_node)}」之间已经有一个选项了")
        seen_pairs.add(pair)
    _, cyclic = topo_order(graph)
    if cyclic:
        names = "、".join(sorted(_title(nodes, i) for i in cyclic)[:4])
        add("cycle", None, f"故事地图里出现了循环：{names} 互相指向，玩家会绕不出去")
    for n in graph.nodes:
        if any(line.speaker is not None and line.speaker not in chars for line in n.lines):
            add("unknown_speaker", n.id, f"「{n.title}」的对白里有不存在的说话人")
        if any(c not in chars for c in n.character_ids):
            add("unknown_character", n.id, f"「{n.title}」的出场角色里有不存在的角色")

    if mode != "incremental":
        starts = [n for n in graph.nodes if n.is_start]
        if not starts:
            add("no_start", None, "还没有设定故事的起点")
        elif len(starts) > 1:
            add("multi_start", None, "故事只能有一个起点")
        out_deg: dict[str, int] = defaultdict(int)
        for e in _valid_edges(graph):
            out_deg[e.from_node] += 1
        endings = [n for n in graph.nodes if n.is_ending]
        story_endings = [n for n in endings if not n.is_gameover]  # 出局结局不占作者设定的结局名额
        for n in graph.nodes:
            od = out_deg.get(n.id, 0)
            if n.is_ending:
                if od > 0:
                    add("ending_has_out_edges", n.id, f"结局「{n.title}」不能再有选项")
            elif od == 0:
                add("dead_end", n.id, f"「{n.title}」没有任何选项，也不是结局，玩家会卡在这里")
            elif od < Limits.OUT_DEGREE_MIN:
                add("out_degree_low", n.id, f"「{n.title}」只有 {od} 个选项，至少需要 {Limits.OUT_DEGREE_MIN} 个")
            elif od > Limits.OUT_DEGREE_MAX:
                add("out_degree_high", n.id, f"「{n.title}」有 {od} 个选项，最多 {Limits.OUT_DEGREE_MAX} 个")
        if len(endings) < Limits.ENDINGS_MIN_ERROR:
            add("too_few_endings", None, f"至少需要 {Limits.ENDINGS_MIN_ERROR} 个结局，现在有 {len(endings)} 个")
        if len(starts) == 1:
            reach = reachable_from_start(graph)
            for n in graph.nodes:
                if n.id not in reach:
                    add("unreachable", n.id, f"从起点走不到「{n.title}」")
        # —— 警告：规模 ——
        g = settings or GenerationSettings()
        lo, hi = g.scenes
        # 超上限在 strict_scale 下沿用同一个 code、升级成错误（不新增 code，前后端契约不变）
        if strict_scale and len(graph.nodes) > hi:
            add("node_count_range", None, f"场景最多 {hi} 个，现在有 {len(graph.nodes)} 个，需要删掉 {len(graph.nodes) - hi} 个")
        elif not lo <= len(graph.nodes) <= hi:
            add("node_count_range", None, f"建议 {lo}–{hi} 个节点，现在有 {len(graph.nodes)} 个", "warn")
        lo, hi = g.endings
        if strict_scale and len(story_endings) > hi:
            add("ending_count_range", None,
                f"结局最多 {hi} 个，现在有 {len(story_endings)} 个，需要合并 {len(story_endings) - hi} 个")
        elif not lo <= len(story_endings) <= hi:
            add("ending_count_range", None, f"建议 {lo}–{hi} 个结局，现在有 {len(story_endings)} 个", "warn")
        if knowledge is not None:
            issues += knowledge_issues(graph, list(knowledge))
        dr = depth_range(graph)
        lo, hi = g.depth
        if dr is not None and (dr[0] < lo or dr[1] > hi):
            add("depth_range", None, f"建议从起点到结局走 {lo}–{hi} 步，现在是 {dr[0]}–{dr[1]} 步", "warn")

    if mode in ("confirm", "publish"):
        for n in graph.nodes:
            if n.content_status != "ready":
                add("empty_content", n.id, f"「{n.title}」的内容还没写好")
    if mode == "publish":
        for n in graph.nodes:
            if n.image_status == "dirty":
                add("image_dirty", n.id, f"「{n.title}」的内容改过了，画面需要重绘")
            elif n.image_status != "ready" or not n.image_url:
                add("missing_image", n.id, f"「{n.title}」还没有画面")

    return ValidationReport(ok=not any(i.severity == "error" for i in issues), issues=issues)


def _no_violation_reach(graph: StoryGraph, start: str, good) -> bool:
    """从 start 出发、不走任何违规选项，能不能走到满足 good 的节点。"""
    nodes = {n.id: n for n in graph.nodes}
    succ: dict[str, list[str]] = defaultdict(list)
    for e in _valid_edges(graph):
        if (e.assessment or {}).get("verdict") != "violation":
            succ[e.from_node].append(e.to_node)
    seen, q = {start}, deque([start])
    while q:
        u = q.popleft()
        if u in nodes and good(nodes[u]):
            return True
        for v in succ.get(u, []):
            if v not in seen:
                seen.add(v)
                q.append(v)
    return False


def knowledge_issues(graph: StoryGraph, point_ids: list[str]) -> list[Issue]:
    """知识库模式的结构规则（ToB 技术设计 6.3）。"""
    nodes = {n.id: n for n in graph.nodes}
    issues: list[Issue] = []

    def add(code, target, message, severity="error"):
        issues.append(Issue(code=code, severity=severity, target=target, message=message))

    edges = _valid_edges(graph)
    for e in edges:
        a = e.assessment or {}
        to = nodes.get(e.to_node)
        if to is None or a.get("verdict") != "violation":
            continue
        if to.is_ending and to.ending_type == "good":
            add("violation_to_good", e.id, f"违规选项「{e.label}」直接通向好结局「{to.title}」")
        elif not to.is_ending and not _no_violation_reach(graph, to.id, lambda n: n.is_ending and not n.is_gameover):
            add("escalation_no_recovery", e.id, f"选了违规的「{e.label}」之后没有任何补救的路线")
    starts = [n for n in graph.nodes if n.is_start]
    if starts and any(n.is_ending and n.ending_type == "good" for n in graph.nodes) and             not _no_violation_reach(graph, starts[0].id, lambda n: n.is_ending and n.ending_type == "good"):
        add("no_compliant_route", None, "没有一条全程合规的路线能走到好结局")
    for n in graph.nodes:
        if n.is_gameover and n.content_status == "ready" and (not n.ending_reason or not n.ending_citation):
            add("gameover_no_reason", n.id, f"出局结局「{n.title}」缺少出局原因或原文出处")
    covered = {p for n in graph.nodes for p in n.point_ids}
    assessed = {(e.assessment or {}).get("point_id") for e in edges} |                {p for n in graph.nodes if n.interaction for p in n.point_ids}
    missing = [pid for pid in point_ids if pid not in covered or pid not in assessed]
    if missing:
        add("point_uncovered", None, f"有 {len(missing)} 个选中的知识点没有在故事里被考查到")
    out_by: dict[str, list] = defaultdict(list)
    for e in edges:
        out_by[e.from_node].append(e)
    for n in graph.nodes:
        if n.interaction and not n.is_ending:
            conds = sorted(e.condition or "" for e in out_by.get(n.id, []))
            if conds != ["fail", "pass"]:
                add("input_edges", n.id, f"填写题「{n.title}」需要恰好两条出边：答对、答错")
    gameovers = sum(1 for n in graph.nodes if n.is_gameover)
    if gameovers > max(1, len(assessed - {None})):
        add("gameover_count", None, f"出局结局有 {gameovers} 个，比被考查的知识点还多", "warn")
    return issues
