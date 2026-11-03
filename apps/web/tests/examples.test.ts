// lib/examples.ts：创作台 TRY 示例的数据要和设置项对得上
import { describe, expect, it } from "vitest";
import { LIMITS } from "@inplay/story-schema";
import { EXAMPLE_GROUPS, mixedBatch } from "../lib/examples";
import { ART_PRESETS, PURPOSE_LABEL } from "../lib/settings";

const all = EXAMPLE_GROUPS.flatMap((g) => g.items);

describe("TRY 示例", () => {
  it("画风和用途都是设置里有的选项，开场长度合法，标签不重复", () => {
    for (const x of all) {
      expect(ART_PRESETS).toContain(x.art_style);
      expect(Object.keys(PURPOSE_LABEL)).toContain(x.purpose);
      expect(x.idea.length).toBeGreaterThanOrEqual(LIMITS.IDEA_MIN);
      expect(x.idea.length).toBeLessThanOrEqual(LIMITS.IDEA_MAX);
    }
    expect(new Set(all.map((x) => x.label)).size).toBe(all.length);
  });

  it("全部模式每类各一个，换一批时轮换到下一个", () => {
    const first = mixedBatch(0), next = mixedBatch(1);
    expect(first.map((b) => b.group)).toEqual(EXAMPLE_GROUPS.map((g) => g.name));
    expect(first.map((b) => b.example)).toEqual(EXAMPLE_GROUPS.map((g) => g.items[0]));
    expect(next.map((b) => b.example)).toEqual(EXAMPLE_GROUPS.map((g) => g.items[1 % g.items.length]));
  });
});
