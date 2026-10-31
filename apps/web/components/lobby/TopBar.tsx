"use client";
// 顶栏（界面设计 5.2）：左 InPlay 字标；中 发现 / 创作 / 看板（当前项暗金下划线）；右 深浅切换 + 登录注册或头像。
// 首页上透明叠在画面上（overlay），滚动后变成实底；看板等页面是实底加底部细线。
import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ThemeToggle, Wordmark } from "@/components/ui/Brand";
import { GuestAvatar } from "@/components/ui/Decor";
import { useIdentity } from "@/lib/identity/IdentityProvider";
import { MySidebar } from "./MySidebar";

export { Wordmark };

function NavLink({ href, active, children }: { href: string; active: boolean; children: string }) {
  return (
    <Link href={href} aria-current={active ? "page" : undefined}
      className={clsx("relative py-2 text-sm transition-colors duration-fast", active ? "text-t1" : "text-t3 hover:text-t1")}
      style={{ letterSpacing: "0.24em", fontWeight: 400 }}>
      {children}
      <span aria-hidden className={clsx("absolute inset-x-0 bottom-0 h-px bg-gold transition-opacity duration-mid", active ? "opacity-100" : "opacity-0")}
        style={{ boxShadow: active ? "0 0 8px var(--gold)" : undefined }} />
    </Link>
  );
}

export function TopBar({ overlay = false }: { overlay?: boolean; solid?: boolean; title?: string }) {
  const { user, ready } = useIdentity();
  const path = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!overlay) return;
    const on = () => setScrolled(window.scrollY > 40);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, [overlay]);
  const floating = overlay && !scrolled;
  const onDash = path?.startsWith("/dashboard") ?? false;
  return (
    <>
      <header className={clsx("left-0 right-0 top-0 z-30 flex items-center justify-between gap-6 px-16 transition-colors duration-mid",
        overlay ? "fixed" : "sticky", floating ? "h-20 border-b border-transparent bg-transparent" : "h-[76px] border-b border-line bg-bg0")}>
        <Wordmark size={22} />
        <nav aria-label="主导航" className="absolute left-1/2 flex -translate-x-1/2 items-center gap-11">
          <NavLink href="/" active={path === "/"}>发现</NavLink>
          <NavLink href="/#create" active={false}>创作</NavLink>
          <NavLink href={user ? "/dashboard" : "/login?next=%2Fdashboard"} active={onDash}>看板</NavLink>
        </nav>
        <div className="flex items-center gap-5">
          <ThemeToggle />
          {user ? (
            <button aria-label="我的" onClick={() => setOpen(true)} className="flex h-11 items-center gap-3 font-mono text-xs text-t3 transition-opacity hover:opacity-80"
              style={{ letterSpacing: "0.1em" }}>
              @{user.username}
              <GuestAvatar name={user.nickname || user.username} size={34} />
            </button>
          ) : ready ? (
            <>
              <Link href="/login" className="text-sm text-t2 transition-colors duration-fast hover:text-t1" style={{ letterSpacing: "0.16em", fontWeight: 400 }}>登录</Link>
              <Link href="/register" className="btn-glass h-10 px-5 text-sm !text-goldtext">注册</Link>
            </>
          ) : null}
        </div>
      </header>
      {user && <MySidebar open={open} onClose={() => setOpen(false)} />}
    </>
  );
}
