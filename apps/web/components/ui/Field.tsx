"use client";
// 输入框（界面设计 v4）：圆角实底输入框，标签在上方
import clsx from "clsx";
import { forwardRef, useEffect, useRef, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from "react";

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={clsx("block", className)}>
      <span className="mb-2 block text-[13px] font-medium text-t1">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-t3">{hint}</span>}
    </label>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} {...rest} className={clsx("underline-input h-11 text-[15px]", className)} />;
});

export function TextArea({ className, autoGrow = true, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { autoGrow?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!autoGrow || !ref.current) return;
    ref.current.style.height = "auto";
    ref.current.style.height = `${ref.current.scrollHeight}px`;
  }, [rest.value, autoGrow]);
  return <textarea ref={ref} rows={2} {...rest} className={clsx("underline-input resize-none py-2 text-base leading-[1.7]", className)} />;
}

/** 失焦或回车时才提交的输入框（避免每个按键都调接口） */
export function CommitInput({ value, onCommit, className, multiline, ...rest }:
  { value: string; onCommit: (v: string) => void; className?: string; multiline?: boolean; placeholder?: string; maxLength?: number; disabled?: boolean }) {
  const ref = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (document.activeElement !== el) el.value = value ?? "";
    if (multiline) {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    }
  }, [value, multiline]);
  const commit = () => {
    const v = ref.current?.value ?? "";
    if (v !== (value ?? "")) onCommit(v);
  };
  if (multiline)
    return (
      <textarea
        ref={ref as any}
        defaultValue={value}
        rows={1}
        onBlur={commit}
        onInput={(e) => {
          const t = e.currentTarget;
          t.style.height = "auto";
          t.style.height = `${t.scrollHeight}px`;
        }}
        className={clsx("underline-input resize-none py-2 text-base leading-[1.7]", className)}
        {...rest}
      />
    );
  return (
    <input
      ref={ref as any}
      defaultValue={value}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
      className={clsx("underline-input h-10 text-[15px]", className)}
      {...rest}
    />
  );
}
