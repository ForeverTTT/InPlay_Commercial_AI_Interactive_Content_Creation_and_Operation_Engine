"use client";
// 顶栏（界面设计 5.2）：透明，滚动后变成 bg-0 加底部细线；左边字标，右边"数据看板"和方形游客头像
import clsx from "clsx";
import Link from "next/link";
import { useEffect, useState } from "react";
import { GuestAvatar } from "@/components/ui/Decor";
import { useIdentity } from "@/lib/identity/IdentityProvider";
import { MySidebar } from "./MySidebar";

export function Wordmark({ className }: { className?: string }) {
  return (
    <Link href="/" className={clsx("font-serif text-lg tracking-[0.06em] text-t1 transition-colors hover:text-gold", className)}
      style={{ fontFamily: "'Cormorant Garamond', 'Noto Serif SC', serif", fontSize: 24 }}>
      InPlay
    </Link>
  );
}

export function TopBar({ solid = false, title }: { solid?: boolean; title?: string }) {
  const { user, ready } = useIdentity();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <>
      <header className={clsx("fixed left-0 right-0 top-0 z-30 flex h-16 items-center justify-between px-10 transition-colors duration-mid",
        solid || scrolled ? "border-b border-line bg-bg0" : "border-b border-transparent bg-transparent")}>
        <div className="flex items-baseline gap-6">
          <Wordmark />
          {title && <span className="text-sm text-t2">{title}</span>}
        </div>
        <nav className="flex items-center gap-7">
          {user ? (
            <>
              <Link href="/dashboard" className="text-sm text-t2 transition-colors duration-fast hover:text-gold">数据看板</Link>
              <button aria-label="我的" onClick={() => setOpen(true)} className="transition-opacity hover:opacity-80">
                <GuestAvatar name={user.nickname || user.username} size={32} />
              </button>
            </>
          ) : ready ? (
            <>
              <Link href="/login" className="text-sm text-t2 transition-colors duration-fast hover:text-gold">登录</Link>
              <Link href="/register" className="border border-gold px-4 py-1.5 text-sm text-gold transition-colors hover:text-goldhi">注册</Link>
            </>
          ) : null}
        </nav>
      </header>
      {user && <MySidebar open={open} onClose={() => setOpen(false)} />}
    </>
  );
}
