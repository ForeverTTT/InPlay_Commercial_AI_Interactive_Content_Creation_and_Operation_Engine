// lib/player/engine.ts：标题 → 对白 → 选项 → 结局（工程架构设计 11.7）
import { describe, expect, it } from "vitest";
import * as E from "../lib/player/engine";

const g: E.PlayableGraph = {
  story: { title: "T" },
  characters: [{ id: "c1", name: "林夏", role: "主角" }],
  start_node: "s",
  nodes: [
    { id: "s", title: "起", narration: "夜。", lines: [{ speaker: "c1", text: "走吧" }], character_ids: ["c1"], image_url: "/a", is_ending: false },
    { id: "a", title: "甲", narration: "", lines: [], character_ids: [], image_url: "/b", is_ending: true, ending_type: "good" },
    { id: "b", title: "乙", narration: "雨", lines: [], character_ids: [], image_url: null, is_ending: true, ending_type: "bad" },
  ],
  edges: [
    { id: "e2", from: "s", to: "b", label: "留下", sort_order: 1 },
    { id: "e1", from: "s", to: "a", label: "离开", sort_order: 0 },
  ],
};

describe("player engine", () => {
  it("从标题开始，逐句读完进入选项，选择后到结局", () => {
    let s = E.start(g);
    expect(s.phase).toBe("title");
    s = E.begin(s);
    expect(E.segments(E.node(g, s.nodeId))).toHaveLength(2);
    s = E.next(g, s);
    expect(s.segIndex).toBe(1);
    s = E.next(g, s);
    expect(s.phase).toBe("choices");
    expect(E.choices(g, "s").map((c) => c.id)).toEqual(["e1", "e2"]);
    s = E.choose(g, s, "e2");
    expect(s.nodeId).toBe("b");
    expect(s.path).toEqual(["s", "b"]);
    s = E.next(g, s);
    expect(s.phase).toBe("ending");
  });

  it("空节点显示省略号；非法选择不改变状态", () => {
    expect(E.segments(E.node(g, "a"))[0].text).toBe("……");
    const s = E.begin(E.start(g));
    expect(E.choose(g, s, "nope")).toBe(s);
  });

  it("试玩可以从指定节点开始；预加载下一步的图片", () => {
    expect(E.start(g, "b").nodeId).toBe("b");
    expect(E.start(g, "missing").nodeId).toBe("s");
    expect(E.upcomingImages(g, "s")).toEqual(["/b"]);
  });
});

describe("knowledge in player", () => {
  const kg: E.PlayableGraph = {
    story: { title: "K" }, characters: [], start_node: "q",
    knowledge: { domain: "合规", points: { p1: { title: "礼品申报", category: "礼品", must_rule: "须申报" } }, sources: {} },
    nodes: [
      { id: "q", title: "回复", narration: "x", lines: [], character_ids: [], image_url: null, is_ending: false,
        interaction: { kind: "input", prompt: "写", answer_rule: { match: "keywords", must_include: [["申报"]], must_not: [], exact: null } } },
      { id: "ok", title: "好", narration: "x", lines: [], character_ids: [], image_url: null, is_ending: true, ending_type: "good" },
      { id: "go", title: "出局", narration: "x", lines: [], character_ids: [], image_url: null, is_ending: true, ending_type: "bad", is_gameover: true },
    ],
    edges: [
      { id: "a", from: "q", to: "ok", label: "申报", sort_order: 0, condition: "pass", assessment: { verdict: "compliant", point: "p1", rationale: "对", source: null } },
      { id: "b", from: "q", to: "go", label: "瞒报", sort_order: 1, condition: "fail", assessment: { verdict: "violation", point: "p1", rationale: "违反", source: null } },
    ],
  };
  it("填写题按判分结果走 pass / fail 出边", () => {
    expect(E.inputEdge(kg, "q", true)?.id).toBe("a");
    expect(E.inputEdge(kg, "q", false)?.id).toBe("b");
  });
  it("复盘列出本局走过的考查点", () => {
    const r = E.recap(kg, ["q", "go"]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ verdict: "violation", point: "礼品申报", option: "瞒报" });
  });
});

describe("verdict note", () => {
  const vg: E.PlayableGraph = {
    story: { title: "V" }, characters: [], start_node: "s",
    knowledge: {
      domain: "合规",
      points: { p1: { title: "礼品限额", category: "礼品", must_rule: "现金、购物卡一律不得接受。" }, p2: { title: "回拨核实", category: "付款", must_rule: null } },
      sources: { s1: { kb: "K", doc: "a.txt", path: "付款 › 账户变更", lines: [87, 89], text: "供应商要求变更收款账户时，必须回拨核实。" } },
    },
    nodes: [
      { id: "s", title: "起", narration: "x", lines: [], character_ids: [], image_url: null, is_ending: false },
      { id: "a", title: "甲", narration: "x", lines: [], character_ids: [], image_url: null, is_ending: true, ending_type: "good" },
    ],
    edges: [
      { id: "r", from: "s", to: "a", label: "收下购物卡", sort_order: 0, assessment: { verdict: "violation", point: "p1", rationale: "x", source: "s1" } },
      { id: "c", from: "s", to: "a", label: "回拨核实", sort_order: 1, assessment: { verdict: "compliant", point: "p2", rationale: "x", source: "s1" } },
      { id: "n", from: "s", to: "a", label: "先吃饭", sort_order: 2, assessment: { verdict: "neutral", point: null, rationale: "", source: null } },
      { id: "q", from: "s", to: "a", label: "答案", sort_order: 3, condition: "pass", assessment: { verdict: "compliant", point: "p2", rationale: "x", source: "s1" } },
    ],
  };
  it("有硬性规定时用规定原文，否则用依据段落原文，并给出出处", () => {
    expect(E.verdictNote(vg, "r")).toMatchObject({ verdict: "violation", quote: "现金、购物卡一律不得接受。" });
    const c = E.verdictNote(vg, "c")!;
    expect(c.quote).toBe("供应商要求变更收款账户时，必须回拨核实。");
    expect(c.where).toBe("a.txt · 付款 › 账户变更 · 第 87–89 行");
  });
  it("中性选项不提示；填写题按判分结果给判定", () => {
    expect(E.verdictNote(vg, "n")).toBeNull();
    expect(E.verdictNote(vg, "q", false)?.verdict).toBe("violation");
  });
});
