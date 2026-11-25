"use client";
// 生成等待（设计稿 A–C）：步骤清单、预计剩余时间、胶片格进度、"刚刚写好"、片场花絮轮播。全部来自已有的进度事件和
// 固定文案，不调用模型。完整版放在空画布中央；compact 版是角落里的小卡片。
import clsx from "clsx";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useMeta } from "@/components/ui/TaskCenter";
import { checklist, type Ctx, FAST_SECS, formatRemaining, frames, remainingSecs } from "@/lib/eta";
import { withDefaults } from "@/lib/settings";
import { useStudio } from "@/lib/store/studio";
import type { JobOut } from "@/lib/types";
import { TIPS } from "@/lib/waiting";

const MAIN = ["storyline", "visual", "intent_characters", "treatment"];

function useNow(active: boolean, every = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(t);
  }, [active, every]);
  return now;
}

/** 当前主要任务的等待信息：清单、剩余时间、胶片格；示例模式下几秒就完成，不估时间 */
export function useWaiting() {
  const s = useStudio();
  const jobs = Object.values(s.activeJobs);
  const job: JobOut | undefined = jobs.find((j) => MAIN.includes(j.system)) ?? jobs[0];
  const now = useNow(!!job);
  const real = useMeta().data?.real ?? true;
  const g = withDefaults(s.detail?.settings);
  const chars = Object.values(s.characters);
  const nodes = Object.values(s.nodes);
  const ctx: Ctx = {
    acts: g.acts, scenes: Math.round((g.scenes[0] + g.scenes[1]) / 2), characters: chars.length,
    avatarsReady: chars.filter((c) => c.avatar_url).length, treatmentReady: !!s.detail?.treatment,
    imagesReady: nodes.filter((n) => n.image_status === "ready").length,
  };
  if (job?.system === "visual" && nodes.length) ctx.scenes = nodes.length;
  const started = job ? new Date(job.created_at).getTime() : now;
  // 进入页面前推送过的进度事件收不到：用任务自带的最新进度补上当前这一步
  const p = job?.progress;
  const seed = p?.step ? { [p.step]: { label: p.label, done: p.done, total: p.total, since: started, at: started } } : {};
  const steps = job ? { ...seed, ...s.steps[job.id] } : {};
  const left = job ? remainingSecs(job.system, steps, started, now, ctx) : null;
  return {
    job, now, steps, ctx, real,
    label: job ? (s.progress[job.id]?.label || job.progress?.label || "") : "",
    items: job ? checklist(job.system, steps, ctx) : [],
    film: job ? frames(job.system, steps, ctx) : null,
    remaining: real ? formatRemaining(left) : "示例模式，几秒内完成",
    elapsedSecs: Math.max(0, Math.floor((now - started) / 1000)),
  };
}

/** 单项任务（续写一段、重绘一张、补全角色、重写文字版故事）还要多久："约 15 秒" / "快好了"；没有在跑返回空字符串 */
export function useJobEta(systems: string[], targetId?: string | null): string {
  const s = useStudio();
  const job = Object.values(s.activeJobs).find((j) => systems.includes(j.system) && (!targetId || j.target_id === targetId));
  const now = useNow(!!job);
  const real = useMeta().data?.real ?? true;
  if (!job) return "";
  if (!real) return "几秒内完成";
  return formatRemaining(Math.max((FAST_SECS[job.system] ?? 15) - (now - new Date(job.created_at).getTime()) / 1000, 3));
}

/** "约 2 分钟" → "预计还要约 2 分钟"；"快好了"、示例模式的说明原样显示 */
export function remainingText(r: string): string {
  return r.startsWith("约") ? `预计还要${r}` : r;
}

export function FilmStrip({ done, total, small }: { done: number; total: number; small?: boolean }) {
  const n = Math.min(total, 30);
  const lit = Math.round((done / Math.max(total, 1)) * n);
  return (
    <span aria-hidden className={clsx("flex items-center", small ? "gap-[3px]" : "gap-1")}>
      {Array.from({ length: n }).map((_, i) => (
        <span key={i} className={clsx("rounded-[3px] border transition-colors duration-mid", small ? "h-2.5 w-1.5" : "h-[18px] flex-1",
          i < lit ? "border-gold bg-gold" : i === lit ? "border-gold" : "border-line2")} />
      ))}
    </span>
  );
}

export function Checklist({ items, dense, inline }: { items: ReturnType<typeof checklist>; dense?: boolean; inline?: boolean }) {
  return (
    <ul className={clsx("flex", inline ? "flex-wrap gap-x-7 gap-y-2 text-[13px]" : "flex-col", !inline && (dense ? "gap-1.5 text-xs" : "gap-2 text-[13px]"))}>
      {items.map((it) => (
        <li key={it.label} className="flex items-center gap-2.5">
          {it.state === "done" ? <span className="w-3 text-center text-good">✓</span>
            : it.state === "active" ? <span className="flex w-3 justify-center"><span className="fluid h-2.5 w-2.5 animate-pulse" /></span>
              : <span className="w-3 text-center text-t4">○</span>}
          <span className={it.state === "todo" ? "text-t3" : it.state === "done" ? "text-t2" : "text-t1"}>{it.label}</span>
          {it.count && <span className="num font-medium text-t1">{it.count}</span>}
        </li>
      ))}
    </ul>
  );
}

function useTip() {
  const [i, setI] = useState(() => Math.floor(Math.random() * TIPS.length));
  useEffect(() => {
    const t = setInterval(() => setI((x) => (x + 1) % TIPS.length), 8000);
    return () => clearInterval(t);
  }, [i]);
  const step = (d: number) => setI((x) => (x + d + TIPS.length) % TIPS.length);
  return { i, tip: TIPS[i], step };
}

function TipArrows({ step }: { step: (d: number) => void }) {
  return (
    <span className="flex shrink-0 gap-2">
      <button type="button" aria-label="上一条" onClick={() => step(-1)} className="rounded-md border border-line p-0.5 text-t2 hover:text-t1"><ChevronLeft size={14} /></button>
      <button type="button" aria-label="下一条" onClick={() => step(1)} className="rounded-md border border-line p-0.5 text-t2 hover:text-t1"><ChevronRight size={14} /></button>
    </span>
  );
}

function TipCarousel({ compact }: { compact?: boolean }) {
  const { i, tip, step } = useTip();
  // 小卡片按内容排版（不撑满父容器，正文最多 3 行），页码一定在卡片里面；大面板撑满高度，让页码贴底
  return (
    <div className={clsx("flex flex-col", !compact && "h-full")}>
      <p className="slate">BEHIND THE SCENES · 片场花絮</p>
      <div key={i} className={clsx("mt-3 fade-in", !compact && "flex-1")} aria-live="polite">
        <p className={clsx("font-serif text-t1", compact ? "text-sm leading-6" : "text-base leading-7")}>{tip.title}</p>
        <p className={clsx("mt-2 text-t2", compact ? "line-clamp-3 text-xs leading-5" : "text-[13px] leading-6")} title={tip.body}>{tip.body}</p>
      </div>
      <div className="mt-3 flex items-center justify-between">
        <span className="font-mono text-[11px] text-t4">{tip.kind} · {i + 1} / {TIPS.length}</span>
        <TipArrows step={step} />
      </div>
    </div>
  );
}

/** 横向状态条（角色页）：标题和剩余时间 │ 横排的步骤 │ 一条花絮。放在角色卡上方，横跨内容宽度，不和下面的两栏混排 */
function WaitingStrip() {
  const w = useWaiting();
  const { i, tip, step } = useTip();
  if (!w.job) return null;
  return (
    <div className="grid w-full max-w-[1180px] grid-cols-[auto_minmax(0,1fr)_minmax(260px,340px)] items-center rounded-[22px] border border-[var(--glass-line)] bg-[var(--glass-solid)] shadow-[0_14px_40px_var(--shadow)] fade-in"
      style={{ boxShadow: "0 18px 50px var(--shadow)" }}>
      <div className="flex flex-col gap-1.5 border-r border-line px-6 py-4">
        <span className="flex items-center gap-2 font-serif text-base text-t1">
          <span aria-hidden className="fluid h-4 w-4 animate-pulse" />{TITLE[w.job.system] ?? w.label}
        </span>
        <span className="font-mono text-[11px] text-t3">{remainingText(w.remaining)}</span>
        {w.film && <FilmStrip small done={w.film.done} total={w.film.total} />}
      </div>
      <div className="px-6 py-4"><Checklist items={w.items} inline /></div>
      <div className="flex h-full items-center gap-3 border-l border-line px-5 py-3">
        <div key={i} className="min-w-0 flex-1 fade-in" aria-live="polite">
          <p className="font-mono text-[10px] text-t4">片场花絮 · {tip.kind}</p>
          <p className="mt-1 truncate font-serif text-[13px] text-t1" title={tip.body}>{tip.title}</p>
          <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-t2">{tip.body}</p>
        </div>
        <TipArrows step={step} />
      </div>
    </div>
  );
}

const TITLE: Record<string, string> = {
  storyline: "故事线正在搭建", visual: "画面正在显影", intent_characters: "角色正在登场", treatment: "文字版故事正在落笔",
};
const HINT: Record<string, string> = {
  storyline: "你可以先去看看角色，地图会一边搭一边出现",
  visual: "画好的场景会直接出现在地图上",
  intent_characters: "名字和身份一写好就会先出现",
  treatment: "写好后可以直接在这里修改",
};

/** 刚刚写好的场景（按出现顺序编号，最新的在上） */
function RecentScenes() {
  const s = useStudio();
  const list = useMemo(() => {
    const order = Object.entries(s.appeared).sort((a, b) => a[1] - b[1]).map(([id]) => id);
    return order.map((id, i) => ({ n: s.nodes[id], no: i + 1 }))
      .filter((x) => x.n && x.n.content_status === "ready").slice(-3).reverse();
  }, [s.appeared, s.nodes]);
  if (!list.length) return null;
  return (
    <div className="mt-4 border-t border-line pt-3">
      <p className="font-mono text-[11px] text-t3">刚刚写好</p>
      <ul className="mt-1.5 flex flex-col gap-1 text-[13px] text-t2">
        {list.map(({ n, no }, i) => (
          <li key={n!.id} className={clsx("fade-in", i === list.length - 1 && list.length === 3 && "text-t3")}>
            <span className="num mr-3 text-[11px] text-t3">SC.{String(no).padStart(2, "0")}</span>{n!.title}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function WaitingStage({ compact = false, strip = false }: { compact?: boolean; strip?: boolean }) {
  if (strip) return <WaitingStrip />;
  return <WaitingPanel compact={compact} />;
}

function WaitingPanel({ compact }: { compact: boolean }) {
  const w = useWaiting();
  if (!w.job) return null;
  const sys = w.job.system;
  const take = w.film ? Math.min(w.film.done + 1, w.film.total) : null;
  if (compact) {
    return (
      <div className="pointer-events-auto w-[320px] rounded-[22px] border border-[var(--glass-line)] bg-[var(--glass-solid)] shadow-[0_14px_40px_var(--shadow)] p-4 fade-in" style={{ boxShadow: "0 18px 50px var(--shadow)" }}>
        <div className="flex items-baseline justify-between">
          <span className="font-serif text-sm text-t1">{TITLE[sys] ?? w.label}</span>
          <span className="font-mono text-[11px] text-t3">{remainingText(w.remaining)}</span>
        </div>
        <div className="mt-3"><Checklist items={w.items} dense /></div>
        <div className="mt-3 border-t border-line pt-3"><TipCarousel compact /></div>
      </div>
    );
  }
  return (
    <div className="pointer-events-auto grid w-[760px] max-w-[92vw] grid-cols-[1.15fr_1fr] rounded-[22px] border border-[var(--glass-line)] bg-[var(--glass-solid)] shadow-[0_14px_40px_var(--shadow)] fade-in"
      style={{ boxShadow: "0 30px 80px var(--shadow)" }}>
      <div className="border-r border-line px-6 py-5">
        <div className="flex items-baseline justify-between">
          <span className="flex items-center gap-2.5 text-xs text-t3"><span aria-hidden className="fluid h-7 w-7" />ON SET · 片场</span>
          {take && <span className="slate">SCENE {String(take).padStart(2, "0")} · TAKE 1</span>}
        </div>
        <p className="m-0 mt-3 text-xl font-semibold text-t1">{TITLE[sys] ?? w.label}</p>
        <p className="mt-1 font-mono text-xs text-t3">{[remainingText(w.remaining), HINT[sys]].filter(Boolean).join(" · ")}</p>
        <div className="mt-4"><Checklist items={w.items} /></div>
        {w.film && <div className="mt-4 flex"><FilmStrip done={w.film.done} total={w.film.total} /></div>}
        {sys === "storyline" && <RecentScenes />}
      </div>
      <div className="px-6 py-5"><TipCarousel /></div>
    </div>
  );
}
