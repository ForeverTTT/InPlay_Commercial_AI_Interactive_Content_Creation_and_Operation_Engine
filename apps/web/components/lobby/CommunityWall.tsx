"use client";
// 社区故事（界面设计 v4）：最热 / 最新（完成率 P1）分段控件；玻璃卡片（剧照 + 片名 + 简介）；
// 作品少于 4 部时最后一位是虚线邀请位；滚动到底加载下一页
import { useInfiniteQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { EmptyState, Skeleton } from "@/components/ui/Decor";
import { community } from "@/lib/api";
import { roman } from "@/lib/format";
import { StoryCard } from "./StoryCard";

type Sort = "hot" | "new";

export function CommunityWall() {
  const router = useRouter();
  const params = useSearchParams();
  const sort: Sort = params.get("sort") === "new" ? "new" : "hot";
  const q = useInfiniteQuery({
    queryKey: ["community", sort],
    queryFn: ({ pageParam }) => community.list(sort, pageParam as number),
    initialPageParam: 0,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    staleTime: 15_000,
    // 切回这个标签页时重新取（全站默认关闭）：在别的标签页删除、下架、发布后，这里不会一直停在旧列表
    refetchOnWindowFocus: true,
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
  const ranked = sort === "hot";
  const tab = (v: Sort | "completion", label: string, disabled = false) => {
    const on = v === sort;
    return (
      <button key={v} type="button" role="tab" aria-selected={on} disabled={disabled} title={disabled ? "下一期开放" : undefined}
        onClick={() => !disabled && router.replace(v === "hot" ? "/" : `/?sort=${v}`, { scroll: false })}
        className={disabled ? "!text-t4" : on ? "" : "hover:text-t1"}>
        {label}
      </button>
    );
  };

  return (
    <section id="community" aria-labelledby="community-title" className="relative mt-[22px] scroll-mt-6">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-1">
          <span className="kicker">THE COMMUNITY</span>
          <h2 id="community-title" className="m-0 text-[24px] font-semibold text-t1">社区故事</h2>
        </div>
        <div role="tablist" aria-label="排序" className="seg">
          {tab("hot", "最热")}
          {tab("new", "最新")}
          {tab("completion", "完成率", true)}
        </div>
      </div>

      {q.isLoading && (
        <div className="mt-[18px] grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}>
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[300px] !rounded-[22px]" />)}
        </div>
      )}
      {!q.isLoading && q.isError && items.length === 0 && (
        <EmptyState title="连接不太顺畅，故事墙暂时打不开"><p className="text-sm text-t3">稍后刷新再试</p></EmptyState>
      )}

      {!q.isLoading && !q.isError && (
        <div className="mt-[18px] grid items-stretch gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}>
          {items.map((c, i) => (
            <div key={c.id} className="relative rise" style={{ animationDelay: `${Math.min(i, 10) * 80}ms` }}>
              <StoryCard card={c} reel={i + 1} rank={ranked ? roman(i + 1) : undefined} highlight={ranked && i === 0} />
            </div>
          ))}
          {items.length < 4 && (
            <a href="#create" className="flex min-h-[300px] flex-col justify-center gap-2.5 rounded-[22px] p-[26px] text-t1"
              style={{ border: "1.5px dashed var(--line-2)", background: "var(--sunk)" }}>
              <span aria-hidden className="text-xs text-t3">{roman(items.length + 1)}</span>
              <span className="text-xl font-semibold leading-snug">下一部，<br />可以是你的</span>
              <span className="text-[13px] text-t2">写下开场 ›</span>
            </a>
          )}
        </div>
      )}
      <div ref={sentinel} className="h-8" />
      {q.isFetchingNextPage && <div className="mt-4 grid grid-cols-4 gap-4"><Skeleton className="h-[300px] !rounded-[22px]" /></div>}
    </section>
  );
}
