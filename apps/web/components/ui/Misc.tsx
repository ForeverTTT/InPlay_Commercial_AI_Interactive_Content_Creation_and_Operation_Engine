"use client";
// 文字分页、下拉菜单、提示条
import * as Select from "@radix-ui/react-select";
import clsx from "clsx";
import { ChevronDown } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

/** 文字分页：当前项下方一条主色粗线 */
export function Tabs<T extends string>({ items, value, onChange, className }:
  { items: { value: T; label: ReactNode; disabled?: boolean; hint?: string }[]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={clsx("flex items-center gap-7", className)} role="tablist">
      {items.map((it) => (
        <button
          key={it.value}
          role="tab"
          aria-selected={it.value === value}
          disabled={it.disabled}
          title={it.hint}
          onClick={() => onChange(it.value)}
          className={clsx(
            "relative pb-2 text-sm transition-colors duration-fast",
            it.value === value ? "font-medium text-t1" : "text-t2 hover:text-t1",
            it.disabled && "text-t3 hover:text-t3",
          )}
        >
          {it.label}
          <span className={clsx("absolute -bottom-px left-0 right-0 h-0.5 rounded-full bg-gold transition-opacity duration-mid", it.value === value ? "opacity-100" : "opacity-0")} />
        </button>
      ))}
    </div>
  );
}

/** 下拉菜单：默认和输入框一致（只有底线）；glass 是看板横幅上的玻璃按钮样式 */
export function Dropdown<T extends string>({ value, onChange, options, className, ariaLabel, variant = "line", prefix }:
  { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; className?: string; ariaLabel: string; variant?: "line" | "glass"; prefix?: string }) {
  return (
    <Select.Root value={value} onValueChange={(v) => onChange(v as T)}>
      <Select.Trigger aria-label={ariaLabel}
        className={clsx(variant === "glass"
          ? "btn-glass h-11 min-w-[96px] justify-between gap-2.5 px-4 text-[13px] !tracking-normal outline-none"
          : "inline-flex h-9 min-w-[96px] items-center justify-between gap-2 rounded border border-[var(--field-line)] bg-field px-3 text-sm text-t1 outline-none transition-colors hover:border-line2 focus:border-teal", className)}>
        {prefix && <span>{prefix}</span>}
        <Select.Value />
        <ChevronDown size={14} strokeWidth={1.5} className="text-t3" />
      </Select.Trigger>
      <Select.Portal>
        <Select.Content position="popper" sideOffset={6} className="glass z-[60] min-w-[160px] !rounded-[14px] p-1 fade-in">
          <Select.Viewport>
            {options.map((o) => (
              <Select.Item key={o.value} value={o.value}
                className="relative cursor-pointer select-none rounded-[10px] px-3 py-2 text-sm text-t2 outline-none data-[highlighted]:bg-chip data-[highlighted]:text-t1 data-[state=checked]:font-medium data-[state=checked]:text-t1">
                <Select.ItemText>{o.label}</Select.ItemText>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}

/** 提示条：屏幕顶部居中，3 秒后淡出；不使用右下角弹出的通知卡 */
export function TopToast({ toast }: { toast: { text: string; tone: "info" | "warn"; at: number } | null }) {
  const [shown, setShown] = useState(toast);
  useEffect(() => {
    if (!toast) return;
    setShown(toast);
    const t = setTimeout(() => setShown(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);
  if (!shown) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-5 z-[70] flex justify-center" key={shown.at}>
      <div className={clsx("glass !rounded-full px-5 py-2.5 text-sm rise", shown.tone === "warn" ? "!border-[color-mix(in_srgb,var(--ember)_45%,transparent)] text-t1" : "text-t1")}>
        {shown.text}
      </div>
    </div>
  );
}
