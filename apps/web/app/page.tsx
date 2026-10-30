// 大厅（界面设计第 5 节）。服务端渲染社区第一页，之后在客户端分页（工程架构设计 11.1）
import { Suspense } from "react";
import { CommunityWall } from "@/components/lobby/CommunityWall";
import { HeroBackdrop } from "@/components/lobby/HeroBackdrop";
import { IdeaInput } from "@/components/lobby/IdeaInput";
import { TopBar } from "@/components/lobby/TopBar";
import type { CommunityCard } from "@/lib/types";

export const dynamic = "force-dynamic";

async function firstPage(): Promise<{ items: CommunityCard[]; next_cursor: number | null } | null> {
  const origin = process.env.INPLAY_API_ORIGIN || "http://127.0.0.1:8000";
  try {
    const r = await fetch(`${origin}/api/community/stories?sort=new&limit=20`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

export default async function Lobby() {
  const initial = await firstPage();
  const backdrops = (initial?.items ?? []).map((c) => c.cover_url).filter(Boolean).slice(0, 5) as string[];
  return (
    <main className="fade-in">
      <TopBar />
      <section className="relative flex h-screen min-h-[640px] items-center">
        <HeroBackdrop images={backdrops} />
        <div className="relative z-10 mx-auto w-full max-w-[1360px] px-10 pt-10">
          <span className="tag mb-6 block">INPLAY · 互动故事</span>
          <h1 className="mb-14 font-serif text-3xl font-normal text-t1">每个故事，都从一句话开始</h1>
          <IdeaInput />
        </div>
      </section>
      <Suspense>
        <CommunityWall initial={initial} />
      </Suspense>
    </main>
  );
}
