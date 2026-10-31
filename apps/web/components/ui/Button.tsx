"use client";
// 按钮（界面设计 4.3）：三级——主按钮（深色金箔 / 浅色墨黑，每屏最多一个）、玻璃按钮（次要）、描边按钮；危险操作用 ember 描边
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
        "relative inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-sm transition-colors duration-fast ease-cine",
        "disabled:opacity-40",
        size === "sm" && "h-9 px-4 text-sm",
        size === "md" && "h-10 px-5 text-sm",
        size === "lg" && "h-[52px] px-7 text-base",
        // primary：暗金描边的玻璃按钮（重要但不是这一屏的主操作）
        variant === "primary" && "glass-flat !border-[color-mix(in_srgb,var(--gold)_60%,transparent)] text-goldtext hover:text-goldhi",
        // solid：主按钮
        variant === "solid" && "btn-gold",
        variant === "ghost" && "btn-glass",
        variant === "text" && "h-auto px-0 text-t2 hover:text-goldtext",
        variant === "danger" && "border border-ember text-bad hover:bg-[color-mix(in_srgb,var(--ember)_10%,transparent)]",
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
      className={clsx("inline-flex h-9 w-9 items-center justify-center rounded-sm text-t2 transition-colors duration-fast hover:bg-bg2 hover:text-t1 disabled:opacity-40", className)}
    >
      {children}
    </button>
  );
}
