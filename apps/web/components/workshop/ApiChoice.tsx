"use client";
// 每一步生成前选接口。选择记在这个故事的生成参数里，也记在本机，下次打开还在。
import type { GenerationSettings } from "@inplay/story-schema";
import { useEffect, useState } from "react";
import { stories } from "@/lib/api";
import { useStudio } from "@/lib/store/studio";
import { withDefaults } from "@/lib/settings";

export type ApiChoice = "openai" | "openrouter" | "qwen";
export const API_CHOICES: { id: ApiChoice; label: string }[] = [
  { id: "openai", label: "GPT" },
  { id: "openrouter", label: "OpenRouter" },
  { id: "qwen", label: "千问" },
];
const KEY = "inplay.api";

function isChoice(v: unknown): v is ApiChoice {
  return v === "openai" || v === "openrouter" || v === "qwen";
}

export function savedChoice(step: string, settings?: GenerationSettings | null): ApiChoice {
  // 本机刚选过的优先：下拉框和接下来的生成用同一个值
  try {
    const local = JSON.parse(localStorage.getItem(KEY) || "{}")[step];
    if (isChoice(local)) return local;
  } catch { /* 忽略 */ }
  const fromStory = settings?.providers?.[step as keyof NonNullable<GenerationSettings["providers"]>];
  if (isChoice(fromStory)) return fromStory;
  return "openai";
}

export function rememberLocal(step: string, value: ApiChoice) {
  try {
    const cur = JSON.parse(localStorage.getItem(KEY) || "{}");
    cur[step] = value;
    localStorage.setItem(KEY, JSON.stringify(cur));
  } catch { /* 忽略 */ }
}

/** 把这一步的接口写进故事。已经是这个值就不动。 */
export async function remember(storyId: string, settings: GenerationSettings | null | undefined, step: string, value?: ApiChoice) {
  const choice = value ?? savedChoice(step, settings);
  rememberLocal(step, choice);
  if (settings?.providers?.[step as keyof NonNullable<GenerationSettings["providers"]>] === choice) return choice;
  const d = await stories.putSettings(storyId, {
    ...withDefaults(settings),
    providers: { ...(settings?.providers ?? {}), [step]: choice },
  });
  useStudio.setState({ detail: d });
  return choice;
}

export function ApiSelect({ step, label }: { step: string; label: string }) {
  const s = useStudio();
  const [value, setValue] = useState<ApiChoice>("openai");
  useEffect(() => { setValue(savedChoice(step, s.detail?.settings)); }, [step, s.detail?.story.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <label className="flex items-center justify-between gap-2 text-[11px] text-t3">
      <span>{label}</span>
      <select
        aria-label={label}
        value={value}
        onChange={(e) => {
          const v = e.target.value as ApiChoice;
          setValue(v);
          rememberLocal(step, v);
          if (s.storyId) void remember(s.storyId, s.detail?.settings, step, v).catch(() => s.say("接口没有保存上", "warn"));
        }}
        className="h-7 rounded-lg border border-line bg-sunk px-2 text-xs text-t1"
      >
        {API_CHOICES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
      </select>
    </label>
  );
}
