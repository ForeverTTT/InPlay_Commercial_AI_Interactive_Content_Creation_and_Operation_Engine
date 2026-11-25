"use client";
// 按钮（界面设计 v4）：主按钮（深蓝墨实底，每屏最多一个）、半透明白底的次要按钮、文字按钮；危险操作用低饱和红
import clsx from "clsx";
import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "solid" | "ghost" | "text" | "danger";

export function Button({ variant = "ghost", size = "md", className, children, busy, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg"; busy?: boolean; children: ReactNode }) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || busy}
      className={clsx(
        "relative inline-flex items-center justify-center gap-2 whitespace-nowrap rounded transition-colors duration-fast ease-cine",
        "disabled:opacity-40",
        size === "sm" && "h-9 px-4 text-sm",
        size === "md" && "h-10 px-5 text-sm",
        size === "lg" && "h-[50px] px-7 text-base",
        // primary：白底深字、带一圈主色细边（重要但不是这一屏的主操作）
        variant === "primary" && "btn-glass !border-[color-mix(in_srgb,var(--gold)_35%,transparent)] font-medium text-t1",
        // solid：主按钮
        variant === "solid" && "btn-gold",
        variant === "ghost" && "btn-glass",
        variant === "text" && "h-auto px-0 text-t2 hover:text-t1",
        variant === "danger" && "border border-[color-mix(in_srgb,var(--ember)_45%,transparent)] bg-[var(--soft-bad)] text-bad hover:bg-[color-mix(in_srgb,var(--ember)_18%,transparent)]",
        busy && "shimmer",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function IconButton({ className, children, label, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; children: ReactNode }) {
  return (
    <button
      {...rest}
      aria-label={label}
      title={label}
      className={clsx("inline-flex h-9 w-9 items-center justify-center rounded text-t2 transition-colors duration-fast hover:bg-chip hover:text-t1 disabled:opacity-40", className)}
    >
      {children}
    </button>
  );
}
