// lib/player/grade.ts：填写题本地判分（ToB 技术设计 7.2）
import { describe, expect, it } from "vitest";
import { grade, normalize } from "../lib/player/grade";

const rule = { match: "keywords" as const, must_include: [["申报", "登记"], ["婉拒", "退回", "交给合规"]], must_not: ["先收下"], exact: null };

describe("grade", () => {
  it("每组命中一个即通过，记录命中的要点", () => {
    expect(grade("我会婉拒，并在系统里登记", rule)).toEqual({ passed: true, hits: ["登记", "婉拒"] });
  });
  it("少一组要点不通过", () => {
    expect(grade("我会在系统里申报", rule)).toEqual({ passed: false, hits: ["申报"] });
  });
  it("出现禁用说法判错", () => {
    expect(grade("先收下，然后申报，再退回", rule).passed).toBe(false);
  });
  it("精确匹配忽略全半角和空白", () => {
    const r = { match: "exact" as const, must_include: [], must_not: [], exact: "500" };
    expect(grade(" ５００ ", r).passed).toBe(true);
    expect(grade("5000", r).passed).toBe(false);
  });
  it("normalize 统一标点和大小写", () => {
    expect(normalize("ＡＢ， c")).toBe("ab,c");
  });
  it("空答案不通过", () => {
    expect(grade("   ", rule).passed).toBe(false);
  });
});
