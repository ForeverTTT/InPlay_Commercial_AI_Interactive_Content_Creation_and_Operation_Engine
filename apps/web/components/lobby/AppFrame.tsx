"use client";
// 应用窗口（界面设计 v4）：外层灰蓝底 + 圆角磨砂窗口；左侧固定侧栏代替原来的顶栏。
// 侧栏：字标、主菜单（发现 / 创作 / 看板 / 知识库）、其他（关于）、生成中的任务、深浅切换、账号卡片；可以收起成只有图标的窄栏（记在本机）。
// 首页上"发现 / 创作"的高亮跟着滚动位置走：滚到创作台是"创作"，其他位置是"发现"；点击时平滑滚动过去，不跳转（和原顶栏一致）。
import clsx from "clsx";
import { BarChart3, BookOpen, Compass, Info, Moon, PanelLeftClose, PanelLeftOpen, PenLine, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { LogoMark } from "@/components/ui/Brand";
import { GuestAvatar } from "@/components/ui/Decor";
import { TaskCenter } from "@/components/ui/TaskCenter";
import { useIdentity } from "@/lib/identity/IdentityProvider";
import { useTheme } from "@/lib/theme";
import { AboutDialog } from "./AboutDialog";
import { MySidebar } from "./MySidebar";

const SIDE_KEY = "inplay.side";

/** 侧栏是否收起：记在本机（不可用时只在本页生效）；工坊侧栏也用同一个设置 */
export function useCollapsed() {
  const [mini, setMini] = useState(false);
  useEffect(() => {
    try { setMini(localStorage.getItem(SIDE_KEY) === "mini"); } catch { /* 忽略 */ }
  }, []);
  const toggle = () => setMini((m) => {
    try { localStorage.setItem(SIDE_KEY, m ? "full" : "mini"); } catch { /* 忽略 */ }
    return !m;
  });
  return { mini, toggle };
}

function NavItem({ href, icon, label, active, mini, onClick }:
  { href: string; icon: ReactNode; label: string; active: boolean; mini: boolean; onClick?: (e: React.MouseEvent) => void }) {
  return (
    <Link href={href} onClick={onClick} aria-current={active ? "page" : undefined} title={mini ? label : undefined} aria-label={mini ? label : undefined}
      className={clsx("flex h-[42px] items-center gap-3 rounded-[14px] text-sm transition-colors duration-fast",
        mini ? "w-12 justify-center" : "px-3",
        active ? "bg-on font-semibold text-t1 shadow-[var(--on-shadow)]" : "text-t2 hover:bg-chip hover:text-t1")}>
      {icon}
      {!mini && label}
    </Link>
  );
}

const ic = { size: 18, strokeWidth: 1.6 } as const;

function SideNav({ mini, onToggle }: { mini: boolean; onToggle: () => void }) {
  const { user, ready } = useIdentity();
  const { theme, toggle: toggleTheme } = useTheme();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [about, setAbout] = useState(false);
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
  const label = (t: string) => !mini && <span className="px-3 pb-1.5 pt-3.5 text-xs text-t3">{t}</span>;
  const sep = mini && <span aria-hidden className="my-2.5 h-px w-7 bg-line" />;
  return (
    <aside aria-label="侧栏" className={clsx("shrink-0 border-r border-[var(--win-line)] transition-[width] duration-mid ease-cine", mini ? "w-[76px]" : "w-[248px]")}
      style={{ background: "var(--side)" }}>
      <div className={clsx("sticky top-4 flex h-[calc(100vh-34px)] flex-col gap-0.5 pb-4 pt-[22px]", mini ? "items-center px-0" : "px-3.5")}>
        <div className={clsx("flex pb-[18px]", mini ? "flex-col items-center gap-2.5" : "items-center justify-between pl-3 pr-1")}>
          <Link href="/" aria-label="InPlay 首页" className="inline-flex items-center gap-2.5 text-t1 transition-opacity hover:opacity-80">
            <LogoMark size={26} />
            {!mini && <span className="text-lg font-semibold" style={{ letterSpacing: "-0.01em" }}>InPlay</span>}
          </Link>
          <button type="button" onClick={onToggle} aria-label={mini ? "展开侧栏" : "收起侧栏"} title={mini ? "展开侧栏" : "收起侧栏"}
            className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-[10px] text-t3 transition-colors hover:bg-chip hover:text-t1">
            {mini ? <PanelLeftOpen size={18} strokeWidth={1.6} /> : <PanelLeftClose size={18} strokeWidth={1.6} />}
          </button>
        </div>
        {label("主菜单")}
        <nav aria-label="主导航" className={clsx("flex flex-col gap-0.5", mini && "items-center")}>
          <NavItem href="/" icon={<Compass {...ic} />} label="发现" mini={mini} active={onHome && section === "discover"} onClick={glide("top")} />
          <NavItem href="/#create" icon={<PenLine {...ic} />} label="创作" mini={mini} active={onHome && section === "create"} onClick={glide("create")} />
          <NavItem href={user ? "/dashboard" : "/login?next=%2Fdashboard"} icon={<BarChart3 {...ic} />} label="看板" mini={mini} active={onDash} />
          {user && <NavItem href="/knowledge" icon={<BookOpen {...ic} />} label="知识库" mini={mini} active={onKb} />}
        </nav>
        {label("其他")}
        {sep}
        <button type="button" aria-haspopup="dialog" aria-expanded={about} onClick={() => setAbout(true)} title={mini ? "关于" : undefined} aria-label={mini ? "关于" : undefined}
          className={clsx("flex h-[42px] items-center gap-3 rounded-[14px] text-sm transition-colors duration-fast",
            mini ? "w-12 justify-center" : "px-3", about ? "bg-on font-semibold text-t1 shadow-[var(--on-shadow)]" : "text-t2 hover:bg-chip hover:text-t1")}>
          <Info {...ic} />{!mini && "关于"}
        </button>
        {/* 深浅切换：展开时是分段控件，收起时是一个图标按钮 */}
        {mini ? (
          <button type="button" onClick={toggleTheme} aria-label={theme === "dark" ? "切换到浅色模式" : "切换到深色模式"} title={theme === "dark" ? "浅色模式" : "深色模式"}
            className="flex h-[42px] w-12 items-center justify-center rounded-[14px] text-t2 transition-colors hover:bg-chip hover:text-t1">
            {theme === "dark" ? <Sun {...ic} /> : <Moon {...ic} />}
          </button>
        ) : (
          <div className="px-3 py-2.5">
            <div className="seg w-full" role="group" aria-label="深浅模式">
              <button type="button" aria-pressed={theme === "light"} onClick={() => theme !== "light" && toggleTheme()} className="flex-1 text-center">浅色</button>
              <button type="button" aria-pressed={theme === "dark"} onClick={() => theme !== "dark" && toggleTheme()} className="flex-1 text-center">深色</button>
            </div>
          </div>
        )}
        <div className={clsx("mt-auto flex flex-col gap-2.5", mini && "items-center")}>
          {user && <TaskCenter compact={mini} placement="side" />}
          {user ? (
            <button type="button" aria-label="我的" onClick={() => setOpen(true)} title={mini ? `@${user.username}` : undefined}
              className={clsx("flex items-center gap-2.5 text-left transition-colors", mini ? "rounded-full" : "rounded-2xl border border-[var(--field-line)] bg-chip p-2.5 hover:bg-field")}>
              <GuestAvatar name={user.nickname || user.username} size={34} />
              {!mini && (
                <>
                  <span className="flex min-w-0 flex-col">
                    <b className="truncate text-[13px] font-semibold text-t1">{user.nickname || user.username}</b>
                    <span className="truncate text-xs text-t3">@{user.username}</span>
                  </span>
                  <span className="ml-auto text-xs text-t3">⌃</span>
                </>
              )}
            </button>
          ) : ready ? (
            <div className={clsx("flex gap-2", mini ? "flex-col items-center" : "")}>
              <Link href="/login" className={clsx("btn-glass h-10 text-sm", mini ? "w-12" : "flex-1")}>登录</Link>
              <Link href="/register" className={clsx("btn-gold h-10 text-sm", mini ? "w-12" : "flex-1")}>注册</Link>
            </div>
          ) : null}
        </div>
      </div>
      {user && <MySidebar open={open} onClose={() => setOpen(false)} />}
      <AboutDialog open={about} onClose={() => setAbout(false)} />
    </aside>
  );
}

/** 页面外框：灰蓝底 + 圆角磨砂窗口 + 侧栏；children 是右侧主内容（随页面滚动） */
export function AppFrame({ children }: { children: ReactNode }) {
  const { mini, toggle } = useCollapsed();
  return (
    <div className="min-h-screen p-4" style={{ background: "var(--frame)" }}>
      <div className="flex min-h-[calc(100vh-32px)] rounded-[28px] border border-[var(--win-line)]"
        style={{ background: "var(--win)", boxShadow: "0 30px 80px var(--shadow)", overflow: "clip" }}>
        <SideNav mini={mini} onToggle={toggle} />
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}
