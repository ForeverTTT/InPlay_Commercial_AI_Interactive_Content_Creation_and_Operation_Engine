// 工坊的步骤和 URL 参数（界面设计第 3 节、6.1）
"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";
import type { Stage } from "@/lib/types";

export type Step = "characters" | "storyline" | "visual" | "publish";
export const STEPS: { key: Step; label: string }[] = [
  { key: "characters", label: "角色" },
  { key: "storyline", label: "故事线" },
  { key: "visual", label: "画面" },
  { key: "publish", label: "试玩与发布" },
];
const ORDER: Stage[] = ["idea", "characters", "characters_locked", "storyline", "storyline_confirmed", "rendered", "published"];
export const stageAtLeast = (s: Stage, t: Stage) => ORDER.indexOf(s) >= ORDER.indexOf(t);

/** 按 stage 能到达的最远一步（步骤条只往前走） */
export function maxStep(stage: Stage): Step {
  if (stageAtLeast(stage, "rendered")) return "publish";
  if (stageAtLeast(stage, "storyline_confirmed")) return "visual";
  if (stageAtLeast(stage, "characters_locked")) return "storyline";
  return "characters";
}
export const stepIndex = (s: Step) => STEPS.findIndex((x) => x.key === s);

export function allowedStep(want: Step | null, stage: Stage, lastStep: string | null): Step {
  const max = maxStep(stage);
  const cand = (want ?? (lastStep as Step | null) ?? max) as Step;
  if (stepIndex(cand) < 0) return max;
  // 发布这一步在画面开始生成后就可以进入
  if (cand === "publish" && stageAtLeast(stage, "storyline_confirmed")) return "publish";
  return stepIndex(cand) <= stepIndex(max) ? cand : max;
}

export function useStudioParams() {
  const sp = useSearchParams();
  const router = useRouter();
  const set = useCallback((patch: Record<string, string | null>) => {
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) p.delete(k);
      else p.set(k, v);
    }
    const qs = p.toString();
    router.replace(`${window.location.pathname}${qs ? `?${qs}` : ""}`, { scroll: false });
  }, [router]);
  return {
    step: (sp.get("step") as Step | null) ?? null,
    view: (sp.get("view") === "data" ? "data" : "edit") as "edit" | "data",
    focus: sp.get("focus"),
    version: sp.get("version"),
    set,
  };
}
