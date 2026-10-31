"use client";
// 账号页面的统一外框 + 受保护页面的登录守卫
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Skeleton } from "@/components/ui/Decor";
import { useIdentity } from "@/lib/identity/IdentityProvider";
import { ThemeToggle, Wordmark } from "@/components/ui/Brand";

export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center px-6 contour fade-in">
      <div className="pointer-events-none absolute inset-0 vignette" />
      <div className="absolute left-16 right-16 top-0 flex h-20 items-center justify-between"><Wordmark /><ThemeToggle /></div>
      <div className="glass relative w-full max-w-[440px] px-10 py-10 rise">
        <span className="kicker">INPLAY · ACCOUNT</span>
        <h1 className="mt-3 font-serif text-xl text-t1" style={{ fontWeight: 900, letterSpacing: "0.06em" }}>{title}</h1>
        {subtitle && <p className="mt-2 text-sm text-t2">{subtitle}</p>}
        <div className="mt-8">{children}</div>
      </div>
      {footer && <div className="relative mt-6 text-sm text-t2">{footer}</div>}
    </main>
  );
}

/** 只有登录后才能看的页面（故事工坊、数据看板）：没登录跳到登录页，登录后回来 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, ready } = useIdentity();
  const router = useRouter();
  useEffect(() => {
    if (ready && !user) {
      const next = window.location.pathname + window.location.search;
      router.replace(`/login?next=${encodeURIComponent(next)}`);
    }
  }, [ready, user, router]);
  if (!ready || !user)
    return (
      <div className="flex h-screen flex-col">
        <div className="flex h-16 items-center border-b border-line px-8"><Skeleton className="h-5 w-32" /></div>
        <div className="flex-1 shimmer" />
      </div>
    );
  return <>{children}</>;
}

/** 安全的回跳地址：只允许站内路径 */
export function safeNext(raw: string | null, fallback = "/"): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return fallback;
  return raw;
}

/** 发验证码按钮的 60 秒倒计时 */
export function useCountdown() {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((x) => x - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return { left, start: () => setLeft(60) };
}

export const USERNAME_RE = /^[A-Za-z0-9_一-龥]{3,20}$/;
export const EMAIL_RE = /^[^@\s]{1,64}@[^@\s]+\.[A-Za-z]{2,}$/;
export function passwordProblem(p: string): string | null {
  if (p.length < 8 || p.length > 64) return "密码需要 8–64 位";
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return "密码需要同时包含字母和数字";
  return null;
}
