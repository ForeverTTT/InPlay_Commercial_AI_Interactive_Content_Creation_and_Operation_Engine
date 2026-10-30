"use client";
// 社区故事墙：最新 / 最热（完成率 P1）；每行 5 张，间距 24px；滚动到底加载下一页
import { useInfiniteQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { EmptyState, Skeleton } from "@/components/ui/Decor";
import { Tabs } from "@/components/ui/Misc";
import { community } from "@/lib/api";
import type { CommunityCard } from "@/lib/types";
import { StoryCard } from "./StoryCard";

type Sort = "new" | "hot" | "completion";

export function CommunityWall({ initial }: { initial: { items: CommunityCard[]; next_cursor: number | null } | null }) {
  const router = useRouter();
  const params = useSearchParams();
  const sort = (params.get("sort") === "hot" ? "hot" : "new") as "new" | "hot";
  const q = useInfiniteQuery({
    queryKey: ["community", sort],
    queryFn: ({ pageParam }) => community.list(sort, pageParam as number),
    initialPageParam: 0,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    initialData: sort === "new" && initial ? { pages: [initial], pageParams: [0] } : undefined,
    staleTime: 15_000,
  });
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => {
      if (es[0].isIntersecting && q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage();
    }, { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
  }, [q]);

  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <section className="relative z-10 mx-auto max-w-[1360px] px-10 pb-24 pt-12">
      <div className="mb-8 flex items-end gap-10 border-b border-line">
        <h2 className="pb-2 font-serif text-xl text-t1">社区</h2>
        <Tabs<Sort>
          value={sort}
          onChange={(v) => router.replace(v === "new" ? "/" : `/?sort=${v}`, { scroll: false })}
          items={[
            { value: "new", label: "最新" },
            { value: "hot", label: "最热" },
            { value: "completion", label: "完成率", disabled: true, hint: "下一期开放" },
          ]}
        />
      </div>
      {q.isLoading && (
        <div className="grid grid-cols-5 gap-6">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="aspect-[2/3]" />)}</div>
      )}
      {!q.isLoading && items.length === 0 && (
        <EmptyState title={q.isError ? "连接不太顺畅，故事墙暂时打不开" : "社区里还没有故事"}>
          <p className="text-sm text-t3">{q.isError ? "稍后刷新再试" : "运行 pnpm db:seed 可以放入官方示范故事，或者在上方写下第一句话"}</p>
        </EmptyState>
      )}
      <div className="grid grid-cols-5 gap-6">
        {items.map((c, i) => (
          <div key={c.id} className="rise" style={{ animationDelay: `${Math.min(i, 10) * 80}ms` }}>
            <StoryCard card={c} />
          </div>
        ))}
      </div>
      <div ref={sentinel} className="h-8" />
      {q.isFetchingNextPage && <div className="mt-6 grid grid-cols-5 gap-6"><Skeleton className="aspect-[2/3]" /></div>}
    </section>
  );
}
