"use client";
// 按钮（界面设计 4.3）：2px 小圆角，主按钮是暗金细框；危险操作用 ember 描边；没有投影、没有弹跳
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
        "relative inline-flex items-center justify-center gap-2 rounded-sm font-sans transition-colors duration-fast ease-cine",
        "disabled:opacity-40",
        size === "sm" && "h-8 px-3 text-sm",
        size === "md" && "h-10 px-5 text-sm",
        size === "lg" && "h-12 px-7 text-base",
        variant === "primary" && "border border-gold text-gold hover:border-goldhi hover:text-goldhi hover:bg-[rgba(200,164,100,0.06)]",
        variant === "solid" && "bg-gold text-bg0 hover:bg-goldhi",
        variant === "ghost" && "border border-line text-t1 hover:border-t3 hover:bg-bg2",
        variant === "text" && "h-auto px-0 text-t2 hover:text-gold",
        variant === "danger" && "border border-ember text-ember hover:bg-[rgba(194,85,63,0.08)]",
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
