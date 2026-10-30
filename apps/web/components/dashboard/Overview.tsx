"use client";
// 全部作品（三个大数字 + 作品表格）和我的游玩（海报网格，"已解锁 2 / 4 个结局"）
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArtPlaceholder, EmptyState, Skeleton, Sparkline } from "@/components/ui/Decor";
import { analytics, me } from "@/lib/api";
import { int, pct, timeAgo } from "@/lib/format";
import type { CommunityCard, Overview } from "@/lib/types";
import { StoryCard } from "../lobby/StoryCard";
import { DataTable, MetricCard } from "./Parts";

export function WorksOverview() {
  const router = useRouter();
  const q = useQuery({ queryKey: ["overview"], queryFn: analytics.overview, refetchInterval: 3000 });
  if (q.isLoading) return <div className="grid grid-cols-3 gap-4"><Skeleton className="h-28" /><Skeleton className="h-28" /><Skeleton className="h-28" /></div>;
  const d = q.data;
  if (!d || !d.works.length)
    return (
      <EmptyState title="你还没有讲过故事">
        <Link href="/#idea" className="text-sm text-gold hover:text-goldhi">回到大厅，从一句话开始</Link>
      </EmptyState>
    );
  type W = Overview["works"][number];
  return (
    <div className="space-y-12">
      <h1 className="font-serif text-xl text-t1">全部作品</h1>
      <div className="grid grid-cols-3 gap-4">
        <MetricCard value={int(d.totals.plays)} label="总游玩" />
        <MetricCard value={int(d.totals.players)} label="总玩家" />
        <MetricCard value={pct(d.totals.completion_rate)} label="平均完成率" />
      </div>
      <DataTable<W> rows={d.works} rowKey={(w) => w.story_id} onClick={(w) => router.push(`/dashboard/${w.story_id}`)}
        cols={[
          { key: "title", label: "作品", width: "40%", sort: (w) => w.title, render: (w) => (
            <span className="flex items-center gap-3">
              <span className="h-8 w-6 shrink-0 overflow-hidden border border-line">
                {w.cover_url
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={w.cover_url} alt="" className="h-full w-full object-cover" />
                  : <ArtPlaceholder seed={w.story_id} className="h-full w-full" shimmer={false} />}
              </span>
              <span className="truncate font-serif text-t1">{w.title}</span>
            </span>
          ) },
          { key: "plays", label: "游玩", align: "right", sort: (w) => w.plays, render: (w) => int(w.plays) },
          { key: "players", label: "玩家", align: "right", sort: (w) => w.players, render: (w) => int(w.players) },
          { key: "cr", label: "完成率", align: "right", sort: (w) => w.completion_rate, render: (w) => pct(w.completion_rate) },
          { key: "trend", label: "7 天趋势", align: "right", render: (w) => <Sparkline data={w.trend7d} /> },
        ]} />
    </div>
  );
}

export function MyPlays() {
  const q = useQuery({ queryKey: ["me", "plays"], queryFn: me.plays });
  if (q.isLoading) return <div className="grid grid-cols-5 gap-6">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="aspect-[2/3]" />)}</div>;
  return (
    <div className="space-y-8">
      <h1 className="font-serif text-xl text-t1">我的游玩</h1>
      {!q.data?.length && (
        <EmptyState title="还没有玩过故事"><Link href="/" className="text-sm text-gold hover:text-goldhi">去大厅看看</Link></EmptyState>
      )}
      <div className="grid grid-cols-5 gap-6 max-[1279px]:grid-cols-4">
        {q.data?.map((p) => {
          const card: CommunityCard = { id: p.story.id, title: p.story.title, logline: null, cover_url: p.story.cover_url, plays: 0,
            completion_rate: null, minutes: 0, endings: p.endings_total ?? 0, nodes: 0, author: "", published_at: p.last_played_at };
          return (
            <div key={p.story.id}>
              <StoryCard card={card} href={`/play/${p.story.id}?src=direct`} stats={false} />
              <p className="mt-3 text-sm text-t2">已解锁 <span className="num text-gold">{p.endings_reached}</span> / {p.endings_total ?? "—"} 个结局</p>
              <p className="text-xs text-t3">{timeAgo(p.last_played_at)}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
