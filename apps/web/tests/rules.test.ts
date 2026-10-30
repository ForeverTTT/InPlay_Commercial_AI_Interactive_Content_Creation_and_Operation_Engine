// 图规则的共享用例（AC-M2-01）：和 Python 读同一个目录，结果必须完全一致
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { validate, wouldCreateCycle } from "../lib/graph/rules";

const DIR = path.resolve(__dirname, "../../../packages/story-schema/fixtures/graphs");
const cases = fs.readdirSync(DIR).filter((f) => f.endsWith(".json"));

describe("graph rules fixtures", () => {
  it("has fixtures", () => expect(cases.length).toBeGreaterThanOrEqual(20));
  for (const f of cases) {
    const c = JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8"));
    it(c.name, () => {
      const r = validate(c.graph, c.characters, c.mode);
      const got = r.issues.map((i) => `${i.code}|${i.severity}|${i.target ?? ""}`).sort();
      const exp = c.expected.map((e: any) => `${e.code}|${e.severity}|${e.target ?? ""}`).sort();
      expect(got).toEqual(exp);
      expect(r.ok).toBe(!c.expected.some((e: any) => e.severity === "error"));
    });
  }
  it("wouldCreateCycle", () => {
    const c = JSON.parse(fs.readFileSync(path.join(DIR, "valid_minimal.json"), "utf8"));
    expect(wouldCreateCycle(c.graph, "n7", "n1")).toBe(true);
    expect(wouldCreateCycle(c.graph, "n4", "n4")).toBe(true);
    expect(wouldCreateCycle(c.graph, "n1", "n9")).toBe(false);
  });
  it("speed: 26 nodes < 5ms", () => {
    const c = JSON.parse(fs.readFileSync(path.join(DIR, "too_many_nodes.json"), "utf8"));
    const t = performance.now();
    for (let i = 0; i < 50; i++) validate(c.graph, c.characters, "publish");
    expect((performance.now() - t) / 50).toBeLessThan(5);
  });
});

describe("benchmark", () => {
  it("20 节点、40 条边的图，校验 < 5ms（AC-M2-02）", () => {
    const nodes = Array.from({ length: 20 }, (_, i) => ({ id: `n${i}`, title: `节点${i}`, is_start: i === 0, is_ending: i >= 16, content_status: "ready" }));
    const edges: { id: string; from_node: string; to_node: string; label: string }[] = [];
    for (let i = 0; i < 16; i++)
      for (const d of [1, 2, 3]) {
        const j = Math.min(19, i + d + (i % 3));
        if (j !== i && !edges.some((e) => e.from_node === `n${i}` && e.to_node === `n${j}`) && edges.length < 40)
          edges.push({ id: `e${edges.length}`, from_node: `n${i}`, to_node: `n${j}`, label: "走" });
      }
    validate({ nodes, edges }, [], "confirm");
    const t = performance.now();
    for (let k = 0; k < 50; k++) validate({ nodes, edges }, [], "confirm");
    expect((performance.now() - t) / 50).toBeLessThan(5);
  });
});
