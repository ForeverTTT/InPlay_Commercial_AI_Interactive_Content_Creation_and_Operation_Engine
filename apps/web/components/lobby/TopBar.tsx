"use client";
// 顶栏（界面设计 5.2）：左 InPlay 字标；中 发现 / 创作 / 看板 / 关于（当前项暗金下划线；关于打开弹窗）；右 深浅切换 + 登录注册或头像。
// 首页上透明叠在画面上（overlay），滚动后变成实底；看板等页面是实底加底部细线。
// 首页上的当前项跟着滚动位置走：滚到创作台是"创作"，其他位置是"发现"；点击时平滑滚动过去，不跳转。
import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ThemeToggle, Wordmark } from "@/components/ui/Brand";
import { GuestAvatar } from "@/components/ui/Decor";
import { TaskCenter } from "@/components/ui/TaskCenter";
import { useIdentity } from "@/lib/identity/IdentityProvider";
import { AboutDialog } from "./AboutDialog";
import { MySidebar } from "./MySidebar";

export { Wordmark };

const navClass = (active: boolean) =>
  clsx("relative py-2 text-sm transition-colors duration-fast", active ? "text-t1" : "text-t3 hover:text-t1");
const navStyle = { letterSpacing: "0.24em", fontWeight: 400 };

function Underline({ active }: { active: boolean }) {
  return (
    <span aria-hidden className={clsx("absolute inset-x-0 bottom-0 h-px bg-gold transition-opacity duration-mid", active ? "opacity-100" : "opacity-0")}
      style={{ boxShadow: active ? "0 0 8px var(--gold)" : undefined }} />
  );
}

function NavLink({ href, active, children, onClick }: { href: string; active: boolean; children: string; onClick?: (e: React.MouseEvent) => void }) {
  return (
    <Link href={href} aria-current={active ? "page" : undefined} onClick={onClick} className={navClass(active)} style={navStyle}>
      {children}
      <Underline active={active} />
    </Link>
  );
}

export function TopBar({ overlay = false }: { overlay?: boolean; solid?: boolean; title?: string }) {
  const { user, ready } = useIdentity();
  const path = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [about, setAbout] = useState(false);
  useEffect(() => {
    if (!overlay) return;
    const on = () => setScrolled(window.scrollY > 40);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, [overlay]);
  const floating = overlay && !scrolled;
  const onDash = path?.startsWith("/dashboard") ?? false;
  const onKb = path?.startsWith("/knowledge") ?? false;
  const onHome = path === "/";
  // 首页滚动位置：创作台占住屏幕中线时高亮"创作"
  const [section, setSection] = useState<"discover" | "create">("discover");
  useEffect(() => {
    if (!onHome) return;
    const on = () => {
      const el = document.getElementById("create");
      if (!el) return;
      const r = el.getBoundingClientRect(), mid = window.innerHeight / 2;
      setSection(r.top <= mid && r.bottom > mid ? "create" : "discover");
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => { window.removeEventListener("scroll", on); window.removeEventListener("resize", on); };
  }, [onHome]);
  /** 首页上点导航：平滑滚动到对应位置（其他页面照常跳到首页） */
  const glide = (id: "top" | "create") => (e: React.MouseEvent) => {
    if (!onHome) return;
    e.preventDefault();
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (id === "top") window.scrollTo({ top: 0, behavior: smooth ? "smooth" : "auto" });
    else document.getElementById("create")?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
    history.replaceState(null, "", id === "top" ? "/" : "/#create");
  };
  return (
    <>
      <header className={clsx("left-0 right-0 top-0 z-30 flex items-center justify-between gap-6 px-16 transition-colors duration-mid",
        overlay ? "fixed" : "sticky", floating ? "h-20 border-b border-transparent bg-transparent" : "h-[76px] border-b border-line bg-bg0")}>
        <Wordmark size={22} />
        <nav aria-label="主导航" className="absolute left-1/2 flex -translate-x-1/2 items-center gap-11">
          <NavLink href="/" active={onHome && section === "discover"} onClick={glide("top")}>发现</NavLink>
          <NavLink href="/#create" active={onHome && section === "create"} onClick={glide("create")}>创作</NavLink>
          <NavLink href={user ? "/dashboard" : "/login?next=%2Fdashboard"} active={onDash}>看板</NavLink>
          {user && <NavLink href="/knowledge" active={onKb}>知识库</NavLink>}
          <button type="button" aria-haspopup="dialog" aria-expanded={about} onClick={() => setAbout(true)}
            className={navClass(about)} style={navStyle}>
            关于
            <Underline active={about} />
          </button>
        </nav>
        <div className="flex items-center gap-5">
          {user && <TaskCenter />}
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
      <AboutDialog open={about} onClose={() => setAbout(false)} />
    </>
  );
}
