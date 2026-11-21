"""FakeLLM：LLM_PROVIDER=fake 时使用（工程架构设计 10.3）。

按输出的 schema 和调用方给的 fake_ctx 用规则生成结果：不花钱、不需要 Key、结果可复现，
生成出来的故事地图满足全部结构规则（12 个节点、3 个结局、每条路线 4 步）。
"""
from __future__ import annotations

import asyncio
import re

from pydantic import BaseModel

from ..contracts import (
    Act,
    CandidatePoint,
    CandidatePoints,
    KAssessmentOut,
    KCitationOut,
    KGraphChunk,
    KInteractionOut,
    KnowledgePlanItem,
    KPlotOutline,
    KSceneContent,
    KSkeletonEdge,
    KSkeletonNode,
    PointGroup,
    PointGroups,
    ReportText,
    Weakness,
    ArtStyle,
    Beat,
    CastPlan,
    CastSlot,
    CharacterCompletion,
    CharacterProfile,
    DialogueLine,
    EndingPlan,
    GraphChunk,
    GraphPatch,
    ImagePrompt,
    IntentDraft,
    ModerationVerdict,
    PlotOutline,
    SceneContent,
    Setting,
    SkeletonEdge,
    SkeletonNode,
    StoryBrief,
    VisualBrief,
    StoryTreatment,
)

NAMES = [("林夏", "主角", "protagonist"), ("Lena", "学伴", "ally"), ("王先生", "房东", "antagonist"),
         ("周老师", "导师", "mentor"), ("阿明", "室友", "foil")]

# 三幕的固定骨架：每条路线都是 4 步
FAKE_ACTS = [
    {"nodes": [("n1", "启程", False, None), ("n2", "第一个难题", False, None), ("n3", "意外的消息", False, None)],
     "edges": [("n1", "n2", "先处理眼前的事"), ("n1", "n3", "先打听消息")]},
    {"nodes": [("n4", "求助", False, None), ("n5", "冒险一试", False, None), ("n6", "暗中观察", False, None),
               ("n7", "正面交涉", False, None)],
     "edges": [("n2", "n4", "向朋友求助"), ("n2", "n5", "自己冒险试试"),
               ("n3", "n6", "先暗中观察"), ("n3", "n7", "直接去问清楚")]},
    {"nodes": [("n8", "转机", False, None), ("n9", "代价", False, None),
               ("e1", "归途", True, "good"), ("e2", "各自的路", True, "neutral"), ("e3", "迷失", True, "bad")],
     "edges": [("n4", "n8", "接受帮助"), ("n4", "n9", "婉拒好意"), ("n5", "n8", "坚持下去"), ("n5", "n9", "见好就收"),
               ("n6", "n8", "把发现告诉大家"), ("n6", "n9", "独自行动"), ("n7", "n8", "选择相信"), ("n7", "n9", "选择怀疑"),
               ("n8", "e1", "抓住机会"), ("n8", "e2", "放手让别人决定"), ("n9", "e2", "承担后果"), ("n9", "e3", "一意孤行")]},
]


def _short_title(idea: str) -> str:
    first = re.split(r"[，。,.!！？?；;、\s]", idea.strip())[0]
    return (first or "无名的故事")[:10]


class FakeLLM:
    def __init__(self, latency_s: float = 0.35):
        self.latency_s = latency_s

    async def generate(self, schema: type[BaseModel], ctx: dict, messages: list[dict]) -> BaseModel:
        if self.latency_s:
            await asyncio.sleep(self.latency_s)
        fn = getattr(self, f"_{schema.__name__}", None)
        if fn is None:
            raise NotImplementedError(f"FakeLLM 不支持 {schema.__name__}")
        return fn(ctx)

    def _IntentDraft(self, ctx):
        idea = ctx.get("idea", "")
        edu = any(k in idea for k in ("留学", "培训", "学习", "入职", "反诈"))
        return IntentDraft(genre="成长冒险", purpose="educate" if edu else "entertain", protagonist="一个刚到新环境的年轻人",
                           central_conflict="在陌生的规则里做出正确选择", setting_hint=idea[:40], tone_hint="紧张而温暖",
                           must_include=[], must_avoid=[], art_style_hint="电影感写实插画",
                           confidence={"protagonist": 0.8, "central_conflict": 0.7, "purpose": 0.8})

    def _StoryBrief(self, ctx):
        idea = ctx.get("idea", "一个故事")
        t = _short_title(idea)
        return StoryBrief(
            title_candidates=[t, f"{t}·选择", f"{t}之后"], title=t, logline=idea[:60], genre="成长冒险",
            tagline_en="A Story of Choices",
            purpose="entertain", setting=Setting(time="现代", place="一座陌生的城市", world_rules=[]),
            tone="紧张而温暖", themes=["选择", "成长"], must_include=[], must_avoid=[],
            art_style=ArtStyle(description="电影感写实插画，柔和的冷暖对比光线，细腻的环境细节",
                               palette=["#1E2A38", "#C8A464", "#6FA8A8"], negative="文字、水印"),
        )

    def _StoryTreatment(self, ctx):
        title = ctx.get("title") or "这个故事"
        names = ctx.get("characters") or ["主角"]
        lead, others = names[0], "、".join(names[1:]) or "身边的人"
        return StoryTreatment(text="\n\n".join([
            f"《{title}》开始于一个普通的早晨。{lead}刚刚来到陌生的环境，一切都还没有头绪，却很快被卷进一件需要立刻做决定的事。",
            f"随着事情推进，{others}陆续出现。有人伸出援手，有人别有用心，{lead}必须判断该相信谁、先做什么。",
            "关键的抉择出现在三个地方：是先求助还是自己冒险一试；是暗中观察还是正面交涉；最后，是坚持原来的计划还是承认自己的错误。",
            f"如果{lead}一路谨慎又肯求助，会迎来好结局：问题解决，也收获了信任；如果一意孤行，就会走向坏结局，失去重要的东西；"
            f"介于两者之间，则是各自上路的开放结局。",
        ]))

    def _ModerationVerdict(self, ctx):
        return ModerationVerdict(allowed=True, reasons=[])

    def _CastPlan(self, ctx):
        return CastPlan(slots=[CastSlot(slot_key=f"c{i + 1}", narrative_function=fn, conflict_role=f"{role}，推动或阻碍主角")
                               for i, (_, role, fn) in enumerate(NAMES[:4])])

    def _CharacterProfile(self, ctx):
        i = int(ctx.get("index", 0)) % len(NAMES)
        name, role, fn = NAMES[i]
        slot = ctx.get("slot", {})
        return CharacterProfile(
            key=slot.get("slot_key", f"c{i + 1}"), name=name, role=role, narrative_function=fn,
            personality=["谨慎", "好奇"] if i == 0 else ["直率", "热心"], motivation="想在这里站稳脚跟",
            speech_style="说话简短，偶尔自嘲" if i == 0 else "语气轻快",
            bio=f"{name}是故事里的{role}。看似平静，心里却有自己的打算。",
            appearance=f"{name}，二十多岁，深色短外套，神情专注，电影感半身像",
        )

    def _CharacterCompletion(self, ctx):
        c = ctx.get("character", {})
        name = c.get("name", "新角色")
        return CharacterCompletion(role=c.get("role") or "路人", personality=["沉稳", "敏锐"], motivation="寻找真相",
                                   speech_style="措辞克制", bio=f"{name}在关键时刻出现，带来新的线索。",
                                   appearance=f"{name}，戴眼镜，灰色风衣，半身像")

    def _PlotOutline(self, ctx):
        return PlotOutline(
            central_conflict="在陌生环境里，每个选择都会改变结局",
            acts=[Act(key=f"act{i + 1}", title=t, planned_nodes=n, beats=[Beat(key=f"b{i + 1}", summary=t)])
                  for i, (t, n) in enumerate([("初来乍到", 3), ("考验", 4), ("抉择", 5)])],
            branch_plan=[], must_include_coverage={},
            endings_plan=[EndingPlan(key="e1", ending_type="good", trigger="信任他人"),
                          EndingPlan(key="e2", ending_type="neutral", trigger="各退一步"),
                          EndingPlan(key="e3", ending_type="bad", trigger="一意孤行")],
        )

    def _GraphChunk(self, ctx):
        i = int(ctx.get("act_index", 0))
        act = FAKE_ACTS[min(i, len(FAKE_ACTS) - 1)]
        chars = ctx.get("characters") or []
        act_key = ctx.get("act_key", f"act{i + 1}")
        nodes = [SkeletonNode(key=k, title=t, summary=f"{t}：主角面临新的情况。", act_ref=act_key,
                              character_ids=chars[: 1 + (j % 2)], is_ending=end, ending_type=et)
                 for j, (k, t, end, et) in enumerate(act["nodes"])]
        edges = [SkeletonEdge(from_key=a, to_key=b, label=lab) for a, b, lab in act["edges"]]
        return GraphChunk(act_ref=act_key, nodes=nodes, edges=edges)

    def _GraphPatch(self, ctx):
        return GraphPatch(ops=[])

    def _SceneContent(self, ctx):
        node = ctx.get("node", {})
        chars = ctx.get("characters") or []
        title = node.get("title", "")
        lines = []
        for k, c in enumerate(chars[:2]):
            lines.append(DialogueLine(speaker=c["id"], text=f"（{title}）{c['name']}：我们得想清楚下一步。" if k == 0
                                      else f"{c['name']}：别急，先看看情况。"))
        lines.append(DialogueLine(speaker=None, text="空气里有一种说不清的紧张。"))
        ending = node.get("is_ending")
        narration = (f"{title}。" + ("故事在这里落下帷幕，你回想起一路上的每个选择。" if ending
                                     else "你站在原地，四周的一切都在等待你的决定。"))
        return SceneContent(
            node_id=node.get("id", ""), narration=narration, lines=lines, mood="紧张",
            choice_setup="" if ending else "两条路摆在眼前。",
            visual_brief=VisualBrief(setting=f"{title}的场景，傍晚", characters_present=[c["id"] for c in chars[:2]],
                                     composition="中景", lighting="冷暖对比", mood="紧张"),
        )

    def _ImagePrompt(self, ctx):
        node = ctx.get("node", {})
        return ImagePrompt(prompt=f"{node.get('title', '')}，电影感写实插画", negative="文字、水印",
                           ref_character_ids=list(ctx.get("characters_present", []))[:4], aspect="16:9")

    # —— 知识库模式（ToB）：规则生成，保证结构规则全部满足 ——
    def _KPlotOutline(self, ctx):
        base = self._PlotOutline(ctx)
        refs = list(ctx.get("points") or [])
        items: list[KnowledgePlanItem] = []
        for i, r in enumerate(refs):
            act = f"act{i % 3 + 1}"
            probe = "input" if act == "act2" and not any(x.probe == "input" for x in items) else "choice"
            on_wrong = "gameover" if act == "act3" and not any(x.on_wrong == "gameover" for x in items) else "escalate"
            items.append(KnowledgePlanItem(act=act, point_refs=[r], probe=probe, on_wrong=on_wrong))
        return KPlotOutline(**base.model_dump(), knowledge_plan=items)

    def _KGraphChunk(self, ctx):
        base = self._GraphChunk(ctx)
        i = int(ctx.get("act_index", 0))
        plan = ctx.get("plan") or []
        refs = [r for it in plan for r in it.get("point_refs", [])]
        has_input = any(it.get("probe") == "input" for it in plan)
        nodes = []
        k = 0
        for n in base.nodes:
            kn = KSkeletonNode(**n.model_dump())
            if not n.is_ending and refs:
                kn.point_refs = [refs[k % len(refs)]]
                k += 1
            if has_input and n.key == "n4":
                kn.interaction_kind = "input"
            nodes.append(kn)
        edges = []
        seen: dict[str, int] = {}
        for e in base.edges:
            j = seen.get(e.from_key, 0)
            seen[e.from_key] = j + 1
            verdict = "compliant" if j == 0 else "violation"
            if e.to_key == "e3":
                verdict = "risky"
            ke = KSkeletonEdge(**e.model_dump(), verdict_hint=verdict, point_ref=refs[0] if refs else None)
            if e.from_key == "n4":
                ke.condition = "pass" if j == 0 else "fail"
            edges.append(ke)
        if i == 2:
            go = next((it for it in plan if it.get("on_wrong") == "gameover"), None)
            gref = (go or {}).get("point_refs", refs[:1] or [None])[0]
            nodes.append(KSkeletonNode(key="g1", title="出局", summary="违反硬性规定，培训到此结束。", act_ref=base.act_ref,
                                       is_ending=True, ending_type="bad", is_gameover=True,
                                       point_refs=[gref] if gref else []))
            edges.append(KSkeletonEdge(from_key="n9", to_key="g1", label="先收下再说", verdict_hint="violation",
                                       point_ref=gref))
        return KGraphChunk(act_ref=base.act_ref, nodes=nodes, edges=edges)

    def _KSceneContent(self, ctx):
        base = self._SceneContent(ctx)
        ev = ctx.get("evidence") or []
        points = ctx.get("points") or []
        ref = points[0]["ref"] if points else None
        cites = [KCitationOut(chunk=ev[0]["label"], quote=ev[0]["text"].strip()[:24])] if ev else []
        assess = [KAssessmentOut(option=o["ref"], verdict=o.get("verdict") or "neutral", point_ref=ref,
                                 rationale="按照制度要求处理" if o.get("verdict") != "violation" else "这样做违反了制度",
                                 violates_rule=o.get("verdict") == "violation")
                  for o in ctx.get("options") or []]
        inter = None
        if ctx.get("input"):
            rule = (points[0].get("must_rule") if points else "") or ""
            word = next((w for w in ("申报", "登记", "回拨", "报告", "回避", "婉拒") if w in rule), None)
            word = word or ((points[0]["title"][:2]) if points else "申报")
            inter = KInteractionOut(prompt="写下你接下来会怎么处理", must_include=[[word]], must_not=["先收下"])
        reason = cite = None
        if ctx.get("gameover"):
            reason = "你在明知规定的情况下仍然这样做，违反了公司制度。"
            cite = cites[0] if cites else None
        return KSceneContent(**base.model_dump(), citations=cites, assessments=assess, interaction=inter,
                             ending_reason=reason, ending_citation=cite)

    def _CandidatePoints(self, ctx):
        secs = ctx.get("sections") or []
        with_cat = [s for s in secs if s.get("category")] or secs
        out = []
        for s in with_cat:
            chunks = s.get("chunks") or []
            if not chunks:
                continue
            rule = None
            for c in chunks:
                for sent in re.split(r"(?<=[。；])", c["text"]):
                    if any(k in sent for k in ("不得", "必须", "一律", "须")) and sent.strip():
                        rule = sent.strip()
                        break
                if rule:
                    break
            out.append(CandidatePoint(title=s.get("heading") or "知识点", summary=chunks[0]["text"].strip()[:40],
                                      kind="rule" if rule else "definition", must_rule=rule, section_ref=s["ref"],
                                      chunk_refs=[chunks[0]["ref"]]))
        return CandidatePoints(points=out)

    def _PointGroups(self, ctx):
        cands = ctx.get("candidates") or []
        cats = list(dict.fromkeys([*(ctx.get("existing") or []), *[c["category"] for c in cands]]))
        return PointGroups(categories=cats, points=[PointGroup(candidate_ids=[c["id"]], title=c["title"],
                                                               category=c["category"]) for c in cands])

    def _ReportText(self, ctx):
        data = ctx.get("input") or {}
        sample = data.get("sample") or {}
        pts = sorted(data.get("points") or [], key=lambda p: (p.get("correct_rate") is None, p.get("correct_rate") or 0))
        weak = [Weakness(category=p["category"], point=p["title"],
                         evidence=f"遇到 {p['seen']} 次，做对率 {round((p.get('correct_rate') or 0) * 100)}%",
                         diagnosis="员工对这条规定的适用情形还不熟悉", recommendation="在下次培训中用案例重点讲解这条规定")
                for p in pts[:3] if p.get("seen")]
        return ReportText(overview=f"本次共 {sample.get('plays', 0)} 局游玩。", weaknesses=weak,
                          strengths=["大部分员工能识别明显的违规行为"], actions=["针对薄弱知识点安排专项复训"])
