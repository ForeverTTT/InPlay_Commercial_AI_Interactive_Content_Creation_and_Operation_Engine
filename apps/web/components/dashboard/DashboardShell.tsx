"use client";
// 数据看板布局（界面设计 8.1）：顶栏 + 左栏（宽 260：全部作品 / 我的游玩 + 作品列表）+ 右侧内容
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArtPlaceholder, GuestAvatar, Skeleton } from "@/components/ui/Decor";
import { analytics } from "@/lib/api";
import { compact } from "@/lib/format";
import { useIdentity } from "@/lib/identity/IdentityProvider";
import { Wordmark } from "../lobby/TopBar";
import { MySidebar } from "../lobby/MySidebar";
import { useState } from "react";

export function DashboardShell({ active, children }: { active: { kind: "works" | "plays" } | { kind: "story"; id: string }; children: ReactNode }) {
  const { nickname } = useIdentity();
  const [open, setOpen] = useState(false);
  const ov = useQuery({ queryKey: ["overview"], queryFn: analytics.overview, refetchInterval: 10_000 });
  const navItem = (on: boolean) => clsx("relative block py-2 pl-4 text-sm transition-colors", on ? "text-t1" : "text-t2 hover:text-t1");
  return (
    <div className="min-h-screen fade-in">
      <header className="fixed inset-x-0 top-0 z-30 flex h-16 items-center justify-between border-b border-line bg-bg0 px-8">
        <div className="flex items-baseline gap-6">
          <Wordmark />
          <span className="font-serif text-base text-t2">数据看板</span>
        </div>
        <button aria-label="我的" onClick={() => setOpen(true)} className="hover:opacity-80"><GuestAvatar name={nickname} size={32} /></button>
      </header>
      <MySidebar open={open} onClose={() => setOpen(false)} />
      <div className="flex pt-16">
        <aside className="sticky top-16 h-[calc(100vh-64px)] w-[260px] shrink-0 overflow-y-auto border-r border-line bg-bg0 py-6 max-[1279px]:w-[200px]">
          <nav className="px-4">
            <Link href="/dashboard" className={navItem(active.kind === "works")}>
              {active.kind === "works" && <span className="absolute inset-y-1.5 left-0 w-px bg-gold" />}全部作品
            </Link>
            <Link href="/dashboard?tab=plays" className={navItem(active.kind === "plays")}>
              {active.kind === "plays" && <span className="absolute inset-y-1.5 left-0 w-px bg-gold" />}我的游玩
            </Link>
          </nav>
          <div className="mx-4 my-5 h-px bg-line" />
          <ul className="px-4">
            {ov.isLoading && [0, 1, 2].map((i) => <li key={i} className="mb-2"><Skeleton className="h-12" /></li>)}
            {ov.data?.works.map((w) => {
              const on = active.kind === "story" && active.id === w.story_id;
              return (
                <li key={w.story_id}>
                  <Link href={`/dashboard/${w.story_id}`} className={clsx("relative flex items-center gap-3 py-2 pl-4 pr-1 transition-colors hover:bg-bg2", on && "bg-bg1")}>
                    {on && <span className="absolute inset-y-1 left-0 w-px bg-gold" />}
                    <span className="h-11 w-8 shrink-0 overflow-hidden border border-line">
                      {w.cover_url
                        // eslint-disable-next-line @next/next/no-img-element
                        ? <img src={w.cover_url} alt="" className="h-full w-full object-cover" />
                        : <ArtPlaceholder seed={w.story_id} className="h-full w-full" shimmer={false} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={clsx("block truncate font-serif text-sm", on ? "text-gold" : "text-t1")}>{w.title}</span>
                      <span className="num text-xs text-t3">游玩 {compact(w.plays)}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
            {ov.data && !ov.data.works.length && <li className="px-4 text-xs text-t3">还没有发布的作品</li>}
          </ul>
        </aside>
        <main className="min-w-0 flex-1 px-10 py-8">{children}</main>
      </div>
    </div>
  );
}
