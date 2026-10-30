// lib/graph/reducer.ts：每种事件一个用例；同一个事件收到两次结果不变（工程架构设计 11.4）
import { describe, expect, it } from "vitest";
import { emptyDraft, reduce } from "../lib/graph/reducer";

const node = (id: string, extra: Record<string, unknown> = {}) => ({ id, key: id, title: id, content_status: "empty", image_status: "none", ...extra });
const edge = (id: string, a: string, b: string) => ({ id, key: id, from_node: a, to_node: b, label: "走" });
const ev = (e: Record<string, unknown>) => ({ job_id: "j", revision: null, ...e }) as any;

describe("reduce", () => {
  it("brief_ready", () => {
    const s = reduce(emptyDraft(), ev({ type: "brief_ready", brief: { title: "T" } }));
    expect(s.brief?.title).toBe("T");
  });

  it("character_added / character_updated 合并且保留头像", () => {
    let s = reduce(emptyDraft(), ev({ type: "character_added", character: { id: "c1", key: "c1", name: "A", role: "x" } }));
    s = reduce(s, ev({ type: "avatar_ready", id: "c1", url: "/api/assets/1" }));
    s = reduce(s, ev({ type: "character_updated", character: { id: "c1", key: "c1", name: "B", role: "x" } }));
    expect(s.characters.c1.name).toBe("B");
    expect(s.characters.c1.avatar_url).toBe("/api/assets/1");
  });

  it("node_added 幂等，保留本地坐标，记录出现时间", () => {
    let s = reduce(emptyDraft(), ev({ type: "node_added", node: node("n1"), revision: 3 }));
    s = { ...s, nodes: { n1: { ...s.nodes.n1, pos: { x: 5, y: 6 } } } };
    const t = s.appeared.n1;
    const s2 = reduce(s, ev({ type: "node_added", node: node("n1"), revision: 3 }));
    expect(Object.keys(s2.nodes)).toEqual(["n1"]);
    expect(s2.nodes.n1.pos).toEqual({ x: 5, y: 6 });
    expect(s2.appeared.n1).toBe(t);
    expect(s2.revision).toBe(3);
  });

  it("node_content 更新内容", () => {
    let s = reduce(emptyDraft(), ev({ type: "node_added", node: node("n1") }));
    s = reduce(s, ev({ type: "node_content", node: node("n1", { narration: "夜", content_status: "ready" }) }));
    expect(s.nodes.n1.narration).toBe("夜");
    expect(s.nodes.n1.content_status).toBe("ready");
  });

  it("edge_added / edge_removed / node_removed 连带删边", () => {
    let s = emptyDraft();
    for (const id of ["a", "b", "c"]) s = reduce(s, ev({ type: "node_added", node: node(id) }));
    s = reduce(s, ev({ type: "edge_added", edge: edge("e1", "a", "b") }));
    s = reduce(s, ev({ type: "edge_added", edge: edge("e2", "b", "c") }));
    s = reduce(s, ev({ type: "edge_added", edge: edge("e2", "b", "c") }));
    expect(Object.keys(s.edges).sort()).toEqual(["e1", "e2"]);
    s = reduce(s, ev({ type: "edge_removed", id: "e1" }));
    expect(Object.keys(s.edges)).toEqual(["e2"]);
    s = reduce(s, ev({ type: "node_removed", id: "b" }));
    expect(Object.keys(s.nodes).sort()).toEqual(["a", "c"]);
    expect(Object.keys(s.edges)).toEqual([]);
    expect(reduce(s, ev({ type: "node_removed", id: "b" }))).toEqual(s);
  });

  it("image_ready", () => {
    let s = reduce(emptyDraft(), ev({ type: "node_added", node: node("n1") }));
    s = reduce(s, ev({ type: "image_ready", id: "n1", url: "/api/assets/9" }));
    expect(s.nodes.n1.image_url).toBe("/api/assets/9");
    expect(s.nodes.n1.image_status).toBe("ready");
    expect(reduce(s, ev({ type: "image_ready", id: "zz", url: "/x" })).nodes).toEqual(s.nodes);
  });

  it("validation / progress / stage_changed / error / done", () => {
    let s = reduce(emptyDraft(), ev({ type: "validation", report: { ok: false, issues: [] }, revision: 7 }));
    expect(s.serverReport?.ok).toBe(false);
    expect(s.revision).toBe(7);
    s = reduce(s, ev({ type: "progress", step: "graph", label: "第二幕正在成形", done: 1, total: 3 }));
    expect(s.progress.j.label).toBe("第二幕正在成形");
    s = reduce(s, ev({ type: "stage_changed", stage: "storyline" }));
    expect(s.stage).toBe("storyline");
    s = reduce(s, ev({ type: "error", code: "upstream_error", message: "这一段没能写成", target: "n1" }));
    expect(s.errors.at(-1)?.target).toBe("n1");
    const before = s;
    s = reduce(s, ev({ type: "done", status: "done" }));
    expect(s.nodes).toBe(before.nodes);
  });

  it("revision 只增不减", () => {
    let s = reduce(emptyDraft(), ev({ type: "node_added", node: node("n1"), revision: 9 }));
    s = reduce(s, ev({ type: "node_added", node: node("n2"), revision: 4 }));
    expect(s.revision).toBe(9);
  });
});
