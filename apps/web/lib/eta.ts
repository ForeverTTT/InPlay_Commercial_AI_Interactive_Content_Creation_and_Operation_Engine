// 生成等待：步骤清单 + 预计剩余时间（不调用模型）。
// 经验耗时来自 2026-11-02 OpenAI 实测：角色阶段 59–63 秒（理解想法约 13 秒、写角色约 7 秒、文字版故事约 27 秒、
// 头像每张约 17 秒同时画）；gpt-5.5 规划约 30 秒、每建一幕约 25 秒；gpt-4.1 写一个场景约 12–15 秒（多个同时写）；
// 场景图每张约 20 秒、同时 10 张。完成 2 项以上后改用实际速度推算。
import type { StepProgress } from "./graph/reducer";

export type Steps = Record<string, StepProgress>;
export type ItemState = "done" | "active" | "todo";
export type ChecklistItem = { label: string; state: ItemState; count?: string };
export type Ctx = { acts: number; scenes: number; characters: number; avatarsReady: number; treatmentReady: boolean;
  imagesReady: number };

const IMAGE_PARALLEL = 10; // 和后端 OpenAI 默认的生图并发一致（IMAGE_MAX_CONCURRENCY）
const SCENE_PARALLEL = 6;
/** 单项任务的经验耗时（秒） */
export const FAST_SECS: Record<string, number> = { avatar: 18, render_node: 22, fill_node: 15, complete_character: 6, treatment: 30, report: 18 };

const sec = (ms: number) => Math.max(0, ms / 1000);

/** 按实际速度推算计数步骤的剩余时间；完成数不够时用经验值 */
function byRate(info: StepProgress | undefined, now: number, total: number, perItem: number, parallel = 1): number {
  const done = info?.done ?? 0;
  const left = Math.max(0, total - done);
  if (info && done >= 2) return (sec(now - info.since) / done) * left;
  return Math.ceil(left / parallel) * perItem;
}

/** 预计还要多少秒；不认识的任务返回 null */
export function remainingSecs(system: string, steps: Steps, startedAt: number, now: number, c: Ctx): number | null {
  const elapsed = sec(now - startedAt);
  if (system === "intent_characters") {
    if (!steps.characters && !steps.avatars && !steps.treatment) return Math.max(60 - elapsed, 45);
    const avatarsLeft = Math.max(0, c.characters - c.avatarsReady);
    const avatars = avatarsLeft ? Math.ceil(avatarsLeft / IMAGE_PARALLEL) * 17 : 0;
    const treatment = c.treatmentReady ? 0 : Math.max(27 - sec(now - (steps.treatment?.since ?? now)), 5);
    return Math.max(avatars, treatment, steps.avatars || steps.treatment ? 0 : 35);
  }
  if (system === "storyline") {
    const g = steps.graph, content = steps.content;
    if (!g) return (steps.plot ? Math.max(30 - sec(now - steps.plot.since), 8) : 30) + c.acts * 25 + 30 + 8;
    // 建图和写场景同时进行：剩余时间取两者里慢的那个。最后一幕开建 30 秒后按已建完处理（之后没有新的建图进度）
    const built = g.done ?? 0;
    const lastBuilt = !!steps.repair || (built >= c.acts - 1 && sec(now - g.at) > 30);
    const acts = lastBuilt ? 0 : Math.max(0, c.acts - built - 1) * 25 + Math.max(25 - sec(now - g.at), 5) + 15;
    const total = content?.total ?? c.scenes;
    const writing = byRate(content, now, total, 13, SCENE_PARALLEL);
    return Math.max(acts, writing) + (steps.repair ? 3 : 8);
  }
  if (system === "visual") {
    // 实测每张约 20 秒、同时 10 张；开头约 15 秒在读剧情图和参考头像。画完 2 张后按实际速度推算
    const v = steps.visual;
    const start = (v?.done ?? 0) === 0 ? Math.max(15 - elapsed, 0) : 0;
    return start + byRate(v, now, v?.total ?? c.scenes, 22, IMAGE_PARALLEL);
  }
  if (system in FAST_SECS) return Math.max(FAST_SECS[system] - elapsed, 3);
  return null;
}

/** "约 2 分钟" / "约 40 秒" / "快好了" */
export function formatRemaining(s: number | null): string {
  if (s == null) return "";
  if (s <= 8) return "快好了";
  if (s < 60) return `约 ${Math.max(10, Math.round(s / 5) * 5)} 秒`;
  const m = Math.round(s / 30) / 2;
  return `约 ${m % 1 ? m.toFixed(1) : m} 分钟`;
}

const st = (done: boolean, active: boolean): ItemState => (done ? "done" : active ? "active" : "todo");

/** 当前任务的步骤清单 */
export function checklist(system: string, steps: Steps, c: Ctx): ChecklistItem[] {
  if (system === "intent_characters") {
    const charsDone = !!(steps.treatment || steps.avatars);
    return [
      { label: "读懂你的想法，写出故事设定", state: st(!!steps.characters || charsDone, !!steps.intent || !steps.characters) },
      { label: "设计角色和关系", state: st(charsDone, !!steps.characters), count: c.characters ? `${c.characters} 位` : undefined },
      { label: "画头像", state: st(c.characters > 0 && c.avatarsReady >= c.characters, charsDone),
        count: c.characters ? `${c.avatarsReady} / ${c.characters}` : undefined },
      { label: "写文字版故事", state: st(c.treatmentReady, !!steps.treatment) },
    ];
  }
  if (system === "storyline") {
    const g = steps.graph, content = steps.content;
    const built = g?.done ?? 0;
    const graphDone = !!steps.repair || (!!content && built >= c.acts - 1 && (content.total ?? 0) > 0 && content.done === content.total);
    return [
      { label: "读懂文字版故事，规划分幕和结局", state: st(!!g, !!steps.plot) },
      { label: "按幕搭建分支", state: st(graphDone, !!g), count: g ? `${Math.min(built + 1, c.acts)} / ${c.acts} 幕` : undefined },
      { label: "逐场落笔", state: st(!!content && content.done === content.total && graphDone, !!content),
        count: content?.total ? `${content.done ?? 0} / ${content.total}` : undefined },
      { label: "检查死路和孤立场景", state: st(false, !!steps.repair) },
    ];
  }
  if (system === "visual") {
    const v = steps.visual;
    return [{ label: "为每一幕作画", state: "active", count: v?.total ? `${v.done ?? 0} / ${v.total}` : `${c.imagesReady} / ${c.scenes}` }];
  }
  return [];
}

/** 胶片格：本阶段要生成的数量和已完成数量 */
export function frames(system: string, steps: Steps, c: Ctx): { done: number; total: number } | null {
  if (system === "intent_characters" && c.characters) return { done: c.avatarsReady, total: c.characters };
  if (system === "storyline" && steps.content?.total) return { done: steps.content.done ?? 0, total: steps.content.total };
  if (system === "visual") {
    const v = steps.visual;
    return v?.total ? { done: v.done ?? 0, total: v.total } : { done: c.imagesReady, total: c.scenes };
  }
  return null;
}
