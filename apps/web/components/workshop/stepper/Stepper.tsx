"use client";
// 步骤条：罗马数字 + 衬线字；当前步骤暗金，已完成的步骤之间连暗金实线，未到的灰色
import clsx from "clsx";
import { Fragment } from "react";
import { ROMAN } from "@/lib/format";
import { STEPS, stepIndex, type Step } from "../steps";

export function Stepper({ current, max, onPick, badge }: { current: Step; max: Step; onPick: (s: Step) => void; badge?: number }) {
  const ci = stepIndex(current);
  const mi = stepIndex(max);
  return (
    <ol className="flex items-center">
      {STEPS.map((s, i) => {
        const reachable = i <= mi || (s.key === "publish" && mi >= 2);
        return (
          <Fragment key={s.key}>
            {i > 0 && <li aria-hidden className={clsx("mx-3 h-px w-10 transition-colors duration-slow", i <= mi ? "bg-gold" : "bg-line")} />}
            <li>
              <button disabled={!reachable} onClick={() => onPick(s.key)}
                className={clsx("relative flex items-baseline gap-2 font-serif transition-colors duration-fast",
                  i === ci ? "text-gold" : reachable ? "text-t2 hover:text-t1" : "text-t3")}>
                <span className="text-base">{ROMAN[i]}</span>
                <span className="text-sm">{s.label}</span>
                {s.key === "visual" && !!badge && (
                  <span className="num absolute -right-4 -top-2 min-w-[16px] border border-gold px-1 text-center font-sans text-[10px] leading-[14px] text-gold">{badge}</span>
                )}
              </button>
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}

export function ViewToggle({ view, onChange, dataEnabled }: { view: "edit" | "data"; onChange: (v: "edit" | "data") => void; dataEnabled: boolean }) {
  return (
    <div className="flex h-8 items-stretch border border-line text-sm">
      {(["edit", "data"] as const).map((v) => (
        <button key={v} disabled={v === "data" && !dataEnabled} onClick={() => onChange(v)}
          title={v === "data" && !dataEnabled ? "发布后才能查看数据" : undefined}
          className={clsx("px-3 transition-colors duration-fast", view === v ? "bg-bg2 text-gold" : "text-t2 hover:text-t1", v === "data" && !dataEnabled && "text-t3 hover:text-t3")}>
          {v === "edit" ? "编辑" : "数据"}
        </button>
      ))}
    </div>
  );
}

export function UnpublishedBadge() {
  return (
    <span className="flex items-center gap-2 text-xs text-t3">
      <span className="h-1.5 w-1.5 bg-gold" style={{ borderRadius: 9999 }} />
      有未发布的修改
    </span>
  );
}
