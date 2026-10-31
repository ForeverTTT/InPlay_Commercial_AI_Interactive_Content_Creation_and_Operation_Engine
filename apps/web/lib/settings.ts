// 生成参数（和 inplay_engine.contracts.GenerationSettings 一致）：默认值就是改造前写死的规模
import type { GenerationSettings } from "@inplay/story-schema";

export type Settings = Required<Pick<GenerationSettings, "characters" | "minutes" | "purpose" | "art_style" | "acts" | "scenes"
  | "endings" | "choices" | "depth" | "dialogue">> & {
  characters: [number, number]; minutes: [number, number]; scenes: [number, number]; endings: [number, number];
  choices: [number, number]; depth: [number, number];
};

export const DEFAULT_SETTINGS: Settings = {
  characters: [3, 5], minutes: [5, 8], purpose: "auto", art_style: "", acts: 3, scenes: [12, 18], endings: [3, 5],
  choices: [2, 3], depth: [4, 7], dialogue: "medium",
};

/** 每个参数允许调的范围（硬上限） */
export const BOUNDS = {
  characters: [2, 6], minutes: [3, 15], acts: [2, 4], scenes: [8, 24], endings: [2, 6], choices: [2, 4], depth: [3, 10],
} as const;

export const PURPOSE_LABEL: Record<Settings["purpose"], string> = { auto: "自动判断", entertain: "娱乐", educate: "教育", promote: "宣传" };
export const DIALOGUE_LABEL: Record<Settings["dialogue"], string> = { short: "简短（2–4 句）", medium: "适中（3–7 句）", long: "充分（6–10 句）" };
export const ART_PRESETS = ["电影感写实插画", "水彩绘本", "日系动画", "黑白漫画分镜", "复古胶片摄影"];

export function withDefaults(s?: Partial<GenerationSettings> | null): Settings {
  return { ...DEFAULT_SETTINGS, ...(s ?? {}) } as Settings;
}

/** 预计耗时和费用：按改造前真实生成的统计（每张图约 0.13 元、文字约 0.06 元 / 场景），并行之后的耗时只是粗估 */
export function estimate(s: Settings) {
  const scenes = Math.round((s.scenes[0] + s.scenes[1]) / 2);
  const chars = Math.round((s.characters[0] + s.characters[1]) / 2);
  const images = scenes + chars;
  const yuan = 0.3 + scenes * 0.06 + images * 0.13;
  const storylineSec = 40 + s.acts * 25 + (s.depth[1] + 1) * 20;
  const visualSec = 75 * Math.ceil(scenes / 16);
  const charSec = 60 + 40;
  const minutes = (charSec + storylineSec + visualSec) / 60;
  return { scenes, images, yuan, minutes, storylineMin: storylineSec / 60 };
}
