"""培训分析报告（ToB 技术设计第 9 节）。

- training_stats：在现有看板口径上（只算正式游玩、不算回退局），用发布快照里的知识点、判定、填写题分组统计；
- build_report_input：只含白名单字段（不含任何 id、版本号、时间戳、玩家信息、玩家原文、知识库原文全文、模型名）；
- AI 文字（任务 report，mid 模型一次结构化调用）：数字必须能在输入里找到，不符重写一次，仍不符删掉含错误数字的句子；
- 缓存：fingerprint = sha256(输入 JSON)；与 stories.report_cache 相同就直接用，只在作者点"重新分析"时重算。
"""
from __future__ import annotations

import hashlib
import json
import re
from collections import Counter, defaultdict
from datetime import datetime, timezone

from inplay_engine.contracts import ReportText

from . import jobs as job_svc
from .metrics import SESSIONS, _rng, resolve

MIN_SAMPLE = 10


def _rate(a: int, b: int) -> float | None:
    return round(a / b, 4) if b else None


async def training_stats(pool, story, version, rng) -> dict | None:
    vids, g = await resolve(pool, story, version)
    if not g or not g.get("knowledge"):
        return None
    rng = _rng(rng)
    kn = g["knowledge"]
    points = kn.get("points") or {}
    nodes = {n["id"]: n for n in g["nodes"]}
    edges = {e["id"]: e for e in g["edges"]}
    sess = await pool.fetch(f"""with {SESSIONS} select id, status, ending_node, duration_ms from s""", vids, rng)
    sids = [r["id"] for r in sess]
    children = await pool.fetch("""select id, parent_session_id from play_sessions
                                   where parent_session_id = any($1::uuid[]) and not is_author""", sids)
    all_ids = sids + [r["id"] for r in children]
    choices = await pool.fetch("""select session_id, node_id, edge_id, meta, seq from play_events
                                  where session_id = any($1::uuid[]) and type = 'choice' and edge_id is not null
                                  order by session_id, seq""", all_ids)
    enters = await pool.fetch("""select node_id, count(*) as n from play_events
                                 where session_id = any($1::uuid[]) and type = 'node_enter' group by node_id""", sids)
    dwell = await pool.fetch("""select node_id, avg(dwell_ms) as d from play_events
                                where session_id = any($1::uuid[]) and type = 'node_exit' and dwell_ms is not null
                                group by node_id""", sids)
    reach = {str(r["node_id"]): r["n"] for r in enters}
    think = {str(r["node_id"]): float(r["d"]) for r in dwell}
    main = set(map(str, sids))

    def verdict_of(eid: str, meta) -> str | None:
        e = edges.get(eid) or {}
        a = e.get("assessment") or {}
        if e.get("condition") in ("pass", "fail"):
            if isinstance(meta, dict) and isinstance(meta.get("passed"), bool):
                return "compliant" if meta["passed"] else "violation"
            return "compliant" if e["condition"] == "pass" else "violation"
        return a.get("verdict")

    def point_of(eid: str) -> str | None:
        e = edges.get(eid) or {}
        p = (e.get("assessment") or {}).get("point")
        if p:
            return p
        n = nodes.get(e.get("from"))
        return (n.get("points") or [None])[0] if n and n.get("interaction") else None

    # —— 知识点 ——
    per = {ref: Counter() for ref in points}
    by_edge = Counter()
    by_node_choices = Counter()
    verdicts = Counter()
    input_total = input_pass = 0
    misses = defaultdict(Counter)  # 节点 → 漏掉的要点
    attempts = Counter()
    seq_by_session: dict[str, list[tuple[str, str | None]]] = defaultdict(list)
    for c in choices:
        sid, eid = str(c["session_id"]), str(c["edge_id"])
        meta = c["meta"]
        v = verdict_of(eid, meta)
        seq_by_session[sid].append((eid, v))
        if sid not in main:
            continue
        by_edge[eid] += 1
        by_node_choices[str(c["node_id"])] += 1
        if v:
            verdicts[v] += 1
        p = point_of(eid)
        if p in per and v:
            per[p]["choices"] += 1
            per[p][v] += 1
        n = nodes.get((edges.get(eid) or {}).get("from"))
        if n and n.get("interaction"):
            input_total += 1
            passed = v == "compliant"
            input_pass += passed
            attempts[n["id"]] += 1
            if not passed:
                hits = set((meta or {}).get("hits") or []) if isinstance(meta, dict) else set()
                for grp in (n["interaction"].get("answer_rule") or {}).get("must_include") or []:
                    if not hits & set(grp):
                        misses[n["id"]][grp[0]] += 1
    probe_nodes = defaultdict(set)
    for e in g["edges"]:
        p = (e.get("assessment") or {}).get("point")
        if p:
            probe_nodes[p].add(e["from"])
    for n in g["nodes"]:
        if n.get("interaction"):
            for p in n.get("points") or []:
                probe_nodes[p].add(n["id"])
    point_rows = []
    for ref, meta in points.items():
        c = per.get(ref, Counter())
        pn = probe_nodes.get(ref, set())
        seen = sum(reach.get(x, 0) for x in pn)
        ds = [think[x] for x in pn if x in think]
        point_rows.append({
            "ref": ref, "title": meta.get("title"), "category": meta.get("category") or "其他",
            "must_rule": meta.get("must_rule"), "seen": seen, "choices": c["choices"],
            "correct_rate": _rate(c["compliant"], c["choices"]), "violation_rate": _rate(c["violation"], c["choices"]),
            "risky_rate": _rate(c["risky"], c["choices"]),
            "avg_think_s": round(sum(ds) / len(ds) / 1000, 1) if ds else None})
    cats: dict[str, dict] = {}
    for r in point_rows:
        cat = cats.setdefault(r["category"], {"category": r["category"], "points": [], "_w": 0, "_s": 0.0})
        cat["points"].append(r)
        if r["correct_rate"] is not None and r["seen"]:
            cat["_w"] += r["seen"]
            cat["_s"] += r["correct_rate"] * r["seen"]
    categories = [{"category": c["category"], "mastery": round(c["_s"] / c["_w"], 4) if c["_w"] else None,
                   "points": c["points"]} for c in cats.values()]
    # —— 局、结局、出局 ——
    plays = len(sess)
    finished = [r for r in sess if r["status"] != "playing"]
    completed = [r for r in sess if r["status"] == "completed"]
    gameover_sessions = [r for r in completed if (nodes.get(str(r["ending_node"])) or {}).get("is_gameover")]
    reasons = Counter((nodes.get(str(r["ending_node"])) or {}).get("ending_reason") or "出局" for r in gameover_sessions)
    endings = Counter(str(r["ending_node"]) for r in completed if r["ending_node"])
    durs = [r["duration_ms"] for r in finished if r["duration_ms"]]
    # 重试改正率：出局后"回到分岔点"重开的局里，在当时选错的那个节点改选了合规选项
    parent_last = {}
    for r in gameover_sessions:
        seq = seq_by_session.get(str(r["id"])) or []
        if seq:
            parent_last[str(r["id"])] = (edges.get(seq[-1][0]) or {}).get("from")
    retries = fixed = 0
    for ch in children:
        node = parent_last.get(str(ch["parent_session_id"]))
        if not node:
            continue
        retries += 1
        fixed += any((edges.get(eid) or {}).get("from") == node and v == "compliant"
                     for eid, v in seq_by_session.get(str(ch["id"]), []))
    # 补救成功率：选了违规选项但没有出局（进入升级情节）之后，下一次选择不再违规
    esc = rec = 0
    for sid in main:
        seq = seq_by_session.get(sid) or []
        for k, (eid, v) in enumerate(seq[:-1]):
            to = nodes.get((edges.get(eid) or {}).get("to")) or {}
            if v == "violation" and not to.get("is_ending"):
                esc += 1
                rec += seq[k + 1][1] != "violation"
    mistakes = []
    for eid, n in by_edge.items():
        e = edges.get(eid) or {}
        a = e.get("assessment") or {}
        v = verdict_of(eid, None)
        if v in ("violation", "risky") and by_node_choices[e.get("from")]:
            mistakes.append({"option": e.get("label"), "scene": (nodes.get(e.get("from")) or {}).get("title"),
                             "rate": round(n / by_node_choices[e.get("from")], 4), "count": n, "verdict": v,
                             "rationale": a.get("rationale") or ""})
    mistakes.sort(key=lambda x: (-x["count"], -x["rate"]))
    input_misses = []
    for nid, cnt in misses.items():
        ref = ((nodes.get(nid) or {}).get("points") or [None])[0]
        for word, k in cnt.most_common(3):
            input_misses.append({"point": (points.get(ref) or {}).get("title") or nodes[nid]["title"], "missing": word,
                                 "share": round(k / attempts[nid], 4)})
    return {
        "domain": kn.get("domain") or "",
        "sample": {"plays": plays, "finished": len(finished), "completed": len(completed),
                   "completion_rate": _rate(len(completed), len(finished)),
                   "gameover_rate": _rate(len(gameover_sessions), plays),
                   "avg_duration_s": round(sum(durs) / len(durs) / 1000) if durs else None,
                   "enough": plays >= MIN_SAMPLE},
        "categories": categories,
        "verdicts": {k: verdicts.get(k, 0) for k in ("compliant", "risky", "violation", "neutral")},
        "input": {"attempts": input_total, "pass_rate": _rate(input_pass, input_total)},
        "retry_fix_rate": _rate(fixed, retries), "retries": retries,
        "recovery_rate": _rate(rec, esc), "escalations": esc,
        "top_mistakes": mistakes[:5],
        "gameover_reasons": [{"reason": k, "share": round(v / len(gameover_sessions), 4)}
                             for k, v in reasons.most_common(5)] if gameover_sessions else [],
        "input_misses": input_misses[:6],
        "endings": [{"title": (nodes.get(k) or {}).get("title") or "（旧版本的结局）",
                     "type": "gameover" if (nodes.get(k) or {}).get("is_gameover") else (nodes.get(k) or {}).get("ending_type"),
                     "share": round(v / len(completed), 4)} for k, v in endings.most_common()] if completed else [],
    }


def build_report_input(title: str, stats: dict) -> dict:
    """给模型的输入：只放白名单字段（第 9.3 节）。"""
    pts = [p for c in stats["categories"] for p in c["points"]]
    return {
        "domain": stats["domain"], "story": title,
        "sample": {"plays": stats["sample"]["plays"], "completion_rate": stats["sample"]["completion_rate"],
                   "gameover_rate": stats["sample"]["gameover_rate"]},
        "points": [{"category": p["category"], "title": p["title"], "must_rule": p["must_rule"], "seen": p["seen"],
                    "correct_rate": p["correct_rate"], "violation_rate": p["violation_rate"],
                    "avg_think_s": p["avg_think_s"]} for p in pts],
        "top_mistakes": [{"option": m["option"], "scene": m["scene"], "rate": m["rate"], "rationale": m["rationale"]}
                         for m in stats["top_mistakes"]],
        "gameover_reasons": stats["gameover_reasons"],
        "input_misses": stats["input_misses"],
        "endings": [{"title": e["title"], "type": e["type"], "share": e["share"]} for e in stats["endings"]],
    }


def fingerprint(data: dict) -> str:
    return hashlib.sha256(json.dumps(data, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


# —— 数字校验 ——
_PCT = re.compile(r"(\d+(?:\.\d+)?)\s*%")
_CNT = re.compile(r"(\d+)\s*(?:次|局|人|个)")


def allowed_numbers(data) -> tuple[set[float], set[int]]:
    pcts, cnts = set(), set()

    def walk(v):
        if isinstance(v, dict):
            for x in v.values():
                walk(x)
        elif isinstance(v, list):
            for x in v:
                walk(x)
        elif isinstance(v, bool):
            pass
        elif isinstance(v, float):
            pcts.add(round(v * 100, 1))
            cnts.add(int(v)) if v == int(v) else None
        elif isinstance(v, int):
            cnts.add(v)
            pcts.add(float(v))
        elif isinstance(v, str):
            for m in re.finditer(r"\d+", v):  # 规定原文里的数字（500 元、5 个工作日）
                cnts.add(int(m.group(0)))
                pcts.add(float(m.group(0)))
    walk(data)
    return pcts, cnts


def bad_numbers(text: str, allowed: tuple[set[float], set[int]]) -> list[str]:
    pcts, cnts = allowed
    bad = []
    for m in _PCT.finditer(text):
        x = float(m.group(1))
        if not any(abs(x - p) <= 1.0 for p in pcts):
            bad.append(m.group(0))
    for m in _CNT.finditer(text):
        if int(m.group(1)) not in cnts:
            bad.append(m.group(0))
    return bad


def _texts(rt: ReportText) -> list[str]:
    return [rt.overview, *rt.strengths, *rt.actions,
            *[f"{w.evidence}{w.diagnosis}{w.recommendation}" for w in rt.weaknesses]]


def strip_bad(rt: ReportText, allowed) -> ReportText:
    def clean(s: str) -> str:
        parts = re.split(r"(?<=[。！？；])", s)
        return "".join(p for p in parts if not bad_numbers(p, allowed))
    rt.overview = clean(rt.overview)
    rt.strengths = [x for x in (clean(s) for s in rt.strengths) if x]
    rt.actions = [x for x in (clean(s) for s in rt.actions) if x]
    for w in rt.weaknesses:
        w.evidence, w.diagnosis, w.recommendation = clean(w.evidence), clean(w.diagnosis), clean(w.recommendation)
    return rt


async def _story(pool, sid):
    return await pool.fetchrow("select id, title, idea, report_cache from stories where id = $1", sid)


async def get(pool, story, version, rng) -> dict:
    stats = await training_stats(pool, story, version, rng)
    if stats is None:
        return {"stats": None, "text": None, "fingerprint": None, "stale": False, "generated_at": None}
    title = story["title"] or (story["idea"] or "")[:16]
    fp = fingerprint(build_report_input(title, stats))
    cache = story["report_cache"] or {}
    return {"stats": stats, "text": cache.get("text"), "fingerprint": fp, "stale": bool(cache) and cache.get("fingerprint") != fp,
            "generated_at": cache.get("generated_at")}


async def regenerate(pool, arq, story, version, rng, player_id: str) -> dict:
    return await job_svc.enqueue(pool, arq, str(story["id"]), "report", params={"version": version, "range": rng,
                                                                                 "force": True}, created_by=player_id)


async def run_job(deps, params: dict) -> None:
    pool = deps.store.pool
    story = await _story(pool, deps.story_id)
    await deps.progress("report", "正在统计游玩数据")
    stats = await training_stats(pool, story, params.get("version"), params.get("range") or "all")
    if stats is None:
        return
    data = build_report_input(story["title"] or (story["idea"] or "")[:16], stats)
    fp = fingerprint(data)
    cache = story["report_cache"] or {}
    if cache.get("fingerprint") == fp and not params.get("force"):
        return
    await deps.progress("report", "正在撰写分析文字")
    allowed = allowed_numbers(data)
    msgs, v = deps.prompts.render("knowledge.report", data=json.dumps(data, ensure_ascii=False, indent=1),
                                  enough=stats["sample"]["enough"])
    rt = await deps.llm.call("mid", ReportText, msgs, node="knowledge.report", prompt_version=v, temperature=0.3,
                             fake_ctx={"input": data})
    bad = [b for t in _texts(rt) for b in bad_numbers(t, allowed)]
    if bad:  # 数字和输入对不上：重写一次
        retry = msgs + [{"role": "assistant", "content": rt.model_dump_json()},
                        {"role": "user", "content": f"这些数字在数据里找不到：{'、'.join(bad[:8])}。请只使用数据里出现的数字，重新输出。"}]
        rt = await deps.llm.call("mid", ReportText, retry, node="knowledge.report", prompt_version=v, temperature=0.2,
                                 fake_ctx={"input": data})
        rt = strip_bad(rt, allowed)
    await pool.execute("update stories set report_cache = $2 where id = $1", deps.story_id,
                       {"fingerprint": fp, "text": rt.model_dump(), "generated_at": datetime.now(timezone.utc).isoformat()})
