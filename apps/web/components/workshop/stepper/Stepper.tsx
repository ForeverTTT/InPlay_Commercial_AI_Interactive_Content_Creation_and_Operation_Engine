"use client";
// 步骤条（界面设计 6.1）：Cinzel 罗马数字 + 文字；完成的步骤暗金，当前步骤下方暗金光线，未到的步骤淡色
import clsx from "clsx";
import { roman } from "@/lib/format";
import { STEPS, stepIndex, type Step } from "../steps";

export function Stepper({ current, max, onPick, badge }: { current: Step; max: Step; onPick: (s: Step) => void; badge?: number }) {
  const ci = stepIndex(current);
  const mi = stepIndex(max);
  return (
    // 窄屏（< 1280）只有当前步骤显示名称，其他步骤只显示罗马数字（悬停看名称），避免文字竖着折行
    <ol aria-label="创作步骤" className="m-0 flex list-none items-center gap-5 p-0 xl:gap-[30px]">
      {STEPS.map((s, i) => {
        const reachable = i <= mi || (s.key === "publish" && mi >= 2);
        const on = i === ci;
        return (
          <li key={s.key}>
            <button disabled={!reachable} onClick={() => onPick(s.key)} aria-current={on ? "step" : undefined} title={s.label} aria-label={s.label}
              className={clsx("relative flex items-baseline gap-2 whitespace-nowrap py-1.5 text-[13px] transition-colors duration-fast",
                on ? "text-t1" : reachable ? "text-t3 hover:text-t1" : "text-t4")}
              style={{ letterSpacing: "0.16em", fontWeight: 400 }}>
              <span className={clsx("font-display text-sm", reachable ? "text-goldtext" : "text-t4")} style={{ fontWeight: 700, letterSpacing: 0 }}>{roman(i + 1)}</span>
              <span className={clsx(!on && "hidden xl:inline")}>{s.label}</span>
              {on && <span aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-gold" style={{ boxShadow: "0 0 8px var(--gold)" }} />}
              {s.key === "visual" && !!badge && (
                <span className="num absolute -right-5 -top-1.5 min-w-[16px] px-1 text-center text-[10px] leading-[14px] text-goldtext" style={{ boxShadow: "0 0 0 1px var(--gold)" }}>{badge}</span>
              )}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export function ViewToggle({ view, onChange, dataEnabled }: { view: "edit" | "data"; onChange: (v: "edit" | "data") => void; dataEnabled: boolean }) {
  return (
    <div role="group" aria-label="视图" className="glass-flat flex h-[38px] items-stretch overflow-hidden text-[13px]">
      {(["edit", "data"] as const).map((v, i) => (
        <button key={v} disabled={v === "data" && !dataEnabled} onClick={() => onChange(v)} aria-pressed={view === v}
          title={v === "data" && !dataEnabled ? "发布后才能查看数据" : undefined}
          className={clsx("whitespace-nowrap px-3.5 transition-colors duration-fast", i > 0 && "border-l border-line",
            view === v ? "text-t1" : "text-t3 hover:text-t1", v === "data" && !dataEnabled && "!text-t4")}
          style={view === v ? { boxShadow: "inset 0 -2px 0 var(--gold)" } : undefined}>
          {v === "edit" ? "编辑" : "数据"}
        </button>
      ))}
    </div>
  );
}

export function UnpublishedBadge() {
  return (
    <span className="flex items-center gap-2 font-mono text-[10px] text-t3" style={{ letterSpacing: "0.12em" }}>
      <span className="h-1.5 w-1.5 rounded-full bg-gold" style={{ boxShadow: "0 0 6px var(--gold)" }} />
      有未发布的修改
    </span>
  );
}
