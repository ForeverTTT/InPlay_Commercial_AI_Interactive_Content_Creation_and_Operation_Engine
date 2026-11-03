// 等待界面：剩余时间的估算和显示、步骤清单、角色身份行、片场花絮文案
import { describe, expect, it } from "vitest";
import { checklist, type Ctx, formatRemaining, frames, remainingSecs, type Steps } from "../lib/eta";
import { personaLine, personaOf } from "../lib/persona";
import { TIPS } from "../lib/waiting";

const ctx: Ctx = { acts: 3, scenes: 15, characters: 4, avatarsReady: 0, treatmentReady: false, imagesReady: 0 };
const at = (since: number, extra: object = {}) => ({ since, at: since, ...extra });

describe("剩余时间", () => {
  it("显示成约 N 秒 / 约 N 分钟 / 快好了", () => {
    expect(formatRemaining(null)).toBe("");
    expect(formatRemaining(5)).toBe("快好了");
    expect(formatRemaining(42)).toBe("约 40 秒");
    expect(formatRemaining(150)).toBe("约 2.5 分钟");
    expect(formatRemaining(118)).toBe("约 2 分钟");
  });

  it("故事线：刚开始按经验值估，场景写了一部分后按实际速度推算", () => {
    const t0 = 1_000_000;
    const start = remainingSecs("storyline", {}, t0, t0, ctx)!;
    expect(start).toBeGreaterThan(120);
    const now = t0 + 200_000;
    const steps: Steps = {
      plot: at(t0), graph: { ...at(t0 + 30_000), done: 2, total: 3, at: t0 + 100_000 },
      content: { ...at(t0 + 100_000), done: 10, total: 15 }, repair: at(now),
    };
    // 100 秒写了 10 个场景 → 剩 5 个约 50 秒
    const left = remainingSecs("storyline", steps, t0, now, ctx)!;
    expect(left).toBeGreaterThan(45);
    expect(left).toBeLessThan(60);
  });

  it("画面：按每张图的实际速度推算；单项任务按经验值倒数", () => {
    const t0 = 0;
    expect(remainingSecs("visual", { visual: { ...at(t0), done: 4, total: 16 } }, t0, 40_000, ctx)).toBeCloseTo(120, 0);
    expect(remainingSecs("render_node", {}, t0, 10_000, ctx)).toBe(12);
    expect(remainingSecs("unknown", {}, t0, 0, ctx)).toBeNull();
  });
});

describe("步骤清单", () => {
  it("角色阶段：头像和文字版故事按实际完成情况打勾", () => {
    const steps: Steps = { intent: at(0), characters: at(1), avatars: at(2), treatment: at(2) };
    const items = checklist("intent_characters", steps, { ...ctx, avatarsReady: 2, treatmentReady: true });
    expect(items.map((i) => i.state)).toEqual(["done", "done", "active", "done"]);
    expect(items[2].count).toBe("2 / 4");
    expect(frames("intent_characters", steps, { ...ctx, avatarsReady: 2 })).toEqual({ done: 2, total: 4 });
  });

  it("故事线：正在建第几幕、写了几个场景", () => {
    const items = checklist("storyline", { plot: at(0), graph: { ...at(1), done: 1, total: 3 }, content: { ...at(2), done: 3, total: 8 } }, ctx);
    expect(items[0].state).toBe("done");
    expect(items[1]).toMatchObject({ state: "active", count: "2 / 3 幕" });
    expect(items[2]).toMatchObject({ state: "active", count: "3 / 8" });
  });
});

describe("角色身份行", () => {
  it("读外貌开头的身份头；没有时只显示身份", () => {
    expect(personaOf("男｜26 岁｜中国人，东亚面孔。短发")).toEqual({ gender: "男", age: "26 岁", ethnicity: "中国人" });
    expect(personaLine("女性|52岁|德国人。灰发", "房东")).toBe("女 · 52岁 · 德国人 · 房东");
    expect(personaLine("短发，白衬衫", "柜员")).toBe("柜员");
  });
});

describe("片场花絮", () => {
  it("两类都有，文字不为空", () => {
    expect(new Set(TIPS.map((t) => t.kind))).toEqual(new Set(["编剧笔记", "使用技巧"]));
    expect(TIPS.every((t) => t.title && t.body.length > 10)).toBe(true);
  });
});
