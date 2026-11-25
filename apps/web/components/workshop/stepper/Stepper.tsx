"use client";
// 步骤条（界面设计 v4）：工坊侧栏里的竖排步骤——完成的步骤绿色 ✓，当前步骤白底高亮，未到的步骤淡色；
// 侧栏收起时只显示圆点（✓ / 罗马数字），悬停看名称
import clsx from "clsx";
import { BarChart3, PenLine } from "lucide-react";
import { roman } from "@/lib/format";
import { STEPS, stepIndex, type Step } from "../steps";

export function Stepper({ current, max, onPick, badge, mini = false }: { current: Step; max: Step; onPick: (s: Step) => void; badge?: number; mini?: boolean }) {
  const ci = stepIndex(current);
  const mi = stepIndex(max);
  return (
    <ol aria-label="创作步骤" className={clsx("m-0 flex list-none flex-col gap-0.5 p-0", mini && "items-center")}>
      {STEPS.map((s, i) => {
        const reachable = i <= mi || (s.key === "publish" && mi >= 2);
        const on = i === ci;
        const done = i < ci && reachable;
        return (
          <li key={s.key}>
            <button disabled={!reachable} onClick={() => onPick(s.key)} aria-current={on ? "step" : undefined} title={s.label} aria-label={s.label}
              className={clsx("relative flex h-[42px] items-center gap-3 whitespace-nowrap rounded-[14px] text-sm transition-colors duration-fast",
                mini ? "w-12 justify-center" : "w-full px-3",
                on ? "bg-on font-semibold text-t1 shadow-[var(--on-shadow)]" : reachable ? "text-t2 hover:bg-chip hover:text-t1" : "text-t4")}>
              <span className={clsx("inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full px-1.5 text-[11px] font-semibold",
                done ? "bg-[var(--soft-good)] text-good" : on ? "bg-gold text-[var(--btn-ink)]" : "bg-sunk text-t3")}>
                {done ? "✓" : roman(i + 1)}
              </span>
              {!mini && s.label}
              {s.key === "visual" && !!badge && (
                <span className={clsx("num min-w-[18px] rounded-full bg-[var(--soft-warn)] px-1.5 text-center text-[10px] font-semibold leading-[18px] text-warn",
                  mini ? "absolute -right-1 -top-1" : "ml-auto")}>{badge}</span>
              )}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export function ViewToggle({ view, onChange, dataEnabled, mini = false }: { view: "edit" | "data"; onChange: (v: "edit" | "data") => void; dataEnabled: boolean; mini?: boolean }) {
  if (mini)
    return (
      <div role="group" aria-label="视图" className="flex flex-col items-center gap-0.5">
        {(["edit", "data"] as const).map((v) => (
          <button key={v} disabled={v === "data" && !dataEnabled} onClick={() => onChange(v)} aria-pressed={view === v} aria-label={v === "edit" ? "编辑" : "数据"}
            title={v === "data" && !dataEnabled ? "发布后才能查看数据" : v === "edit" ? "编辑" : "数据"}
            className={clsx("flex h-10 w-12 items-center justify-center rounded-[14px] text-[13px] transition-colors",
              view === v ? "bg-sunk font-semibold text-t1" : "text-t3 hover:text-t1", v === "data" && !dataEnabled && "!text-t4")}>
            {v === "edit" ? <PenLine size={17} strokeWidth={1.6} /> : <BarChart3 size={17} strokeWidth={1.6} />}
          </button>
        ))}
      </div>
    );
  return (
    <div role="group" aria-label="视图" className="seg w-full">
      {(["edit", "data"] as const).map((v) => (
        <button key={v} disabled={v === "data" && !dataEnabled} onClick={() => onChange(v)} aria-pressed={view === v}
          title={v === "data" && !dataEnabled ? "发布后才能查看数据" : undefined}
          className={clsx("flex-1 text-center transition-colors duration-fast", view !== v && "hover:text-t1", v === "data" && !dataEnabled && "!text-t4")}>
          {v === "edit" ? "编辑" : "数据"}
        </button>
      ))}
    </div>
  );
}

export function UnpublishedBadge() {
  return (
    <span className="flex items-center gap-2 text-xs text-t3">
      <span className="h-1.5 w-1.5 rounded-full bg-warn" />
      有未发布的修改
    </span>
  );
}
