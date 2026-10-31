// 首页（界面设计第 5 节）。服务端取社区"最热"第一页，用作本周精选和品牌首屏的剧照；之后在客户端分页（工程架构设计 11.1）
import { Suspense } from "react";
import { Home } from "@/components/lobby/Home";
import type { CommunityCard } from "@/lib/types";

export const dynamic = "force-dynamic";

async function hotStories(): Promise<CommunityCard[]> {
  const origin = process.env.INPLAY_API_ORIGIN || "http://127.0.0.1:8000";
  try {
    const r = await fetch(`${origin}/api/community/stories?sort=hot&limit=6`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    return r.ok ? ((await r.json()).items as CommunityCard[]) : [];
  } catch {
    return [];
  }
}

export default async function Lobby() {
  const hot = await hotStories();
  return (
    <Suspense>
      <Home hot={hot} />
    </Suspense>
  );
}
