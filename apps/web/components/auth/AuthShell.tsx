"use client";
// 账号页面的统一外框（界面设计 v4：应用窗口，左侧品牌栏 + 剧照，右侧表单卡片）+ 受保护页面的登录守卫
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ArtPlaceholder, Skeleton } from "@/components/ui/Decor";
import { community } from "@/lib/api";
import { useIdentity } from "@/lib/identity/IdentityProvider";
import { useTheme } from "@/lib/theme";
import { Wordmark } from "@/components/ui/Brand";

/** 卡片下方的切换入口（登录 ↔ 注册 ↔ 找回密码）：一条玻璃横条，左边一句话，右边一个按钮 */
export interface AuthSwitch { lead: string; note: string; action: string; en: string; href: string }

export function AuthShell({ title, subtitle, children, switchTo }: { title: string; subtitle?: string; children: ReactNode; switchTo?: AuthSwitch }) {
  const { theme, toggle } = useTheme();
  // 左侧品牌栏的剧照：社区最热的第一部作品封面（取不到时用色块占位）
  const hot = useQuery({ queryKey: ["community", "auth-cover"], queryFn: async () => (await community.list("hot", 0, 1)).items, staleTime: 5 * 60_000 });
  const cover = hot.data?.[0]?.cover_url ?? null;
  return (
    <div className="min-h-screen p-4" style={{ background: "var(--frame)" }}>
      <div className="flex min-h-[calc(100vh-32px)] rounded-[28px] border border-[var(--win-line)]" style={{ background: "var(--win)", boxShadow: "0 30px 80px var(--shadow)", overflow: "clip" }}>
        <aside className="flex w-[420px] shrink-0 flex-col gap-4 border-r border-[var(--win-line)] px-[18px] pb-[18px] pt-[22px]" style={{ background: "var(--side)" }}>
          <Wordmark size={20} className="pl-1.5" />
          <div className="relative min-h-[240px] flex-1 overflow-hidden rounded-[20px]">
            {cover
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={cover} alt="" className="photo absolute inset-0 h-full w-full object-cover" />
              : <ArtPlaceholder seed="inplay" className="absolute inset-0" shimmer={false} />}
          </div>
          <div className="flex items-center justify-between">
            <Link href="/" className="btn-glass h-[34px] gap-1.5 px-3 text-[13px]"><ArrowLeft size={14} strokeWidth={1.6} />返回首页</Link>
            <div className="seg" role="group" aria-label="深浅模式">
              <button type="button" aria-pressed={theme === "light"} onClick={() => theme !== "light" && toggle()}>浅色</button>
              <button type="button" aria-pressed={theme === "dark"} onClick={() => theme !== "dark" && toggle()}>深色</button>
            </div>
          </div>
        </aside>
        <main className="flex flex-1 flex-col items-center justify-center gap-3.5 px-8 py-10 fade-in">
          <div className="panel w-full max-w-[440px] px-[34px] pb-7 pt-[34px] rise">
            <span className="kicker">INPLAY · ACCOUNT</span>
            <h1 className="m-0 mt-1.5 text-[26px] font-semibold text-t1">{title}</h1>
            {subtitle && <p className="m-0 mt-1.5 text-sm text-t2">{subtitle}</p>}
            <div className="mt-6">{children}</div>
          </div>
          {switchTo && (
            <div className="panel flex w-full max-w-[440px] items-center justify-between gap-6 px-5 py-4 rise" style={{ animationDelay: "120ms" }}>
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm font-medium text-t1">{switchTo.lead}</span>
                <span className="text-xs text-t3">{switchTo.note}</span>
              </div>
              <Link href={switchTo.href} className="btn-glass group h-[34px] shrink-0 gap-2 px-3 text-[13px]">
                {switchTo.action}
                <span className="kbd">{switchTo.en}</span>
                <ArrowRight size={14} strokeWidth={1.6} className="transition-transform duration-fast group-hover:translate-x-0.5" />
              </Link>
            </div>
          )}
        </main>
      </div>
    </div>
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
      <div className="flex h-screen flex-col gap-4 p-4" style={{ background: "var(--frame)" }}>
        <div className="flex-1 overflow-hidden rounded-[28px] shimmer" />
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
