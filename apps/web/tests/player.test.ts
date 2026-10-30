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
