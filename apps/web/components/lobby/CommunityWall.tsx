"use client";
// 社区故事（界面设计 5.2）：最热 / 最新（完成率 P1）；2:3 海报，最热时左侧是 190px 的 Cinzel 罗马数字描边排名；
// 作品少于 4 部时最后一位是玻璃邀请位；滚动到底加载下一页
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
        className={`relative py-2 text-sm transition-colors ${on ? "text-t1" : disabled ? "text-t4" : "text-t3 hover:text-t1"}`}
        style={{ letterSpacing: "0.2em", fontWeight: 400 }}>
        {label}
        {on && <span aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-gold" />}
      </button>
    );
  };

  return (
    <section id="community" aria-labelledby="community-title" className="relative mx-auto max-w-[1440px] scroll-mt-20 px-16 pb-[120px] pt-24">
      <div className="flex flex-wrap items-end justify-between gap-6 border-b border-line2 pb-[22px]">
        <div className="flex flex-col gap-3">
          <span className="kicker" style={{ fontSize: 12 }}>THE COMMUNITY</span>
          <h2 id="community-title" className="m-0 font-serif text-2xl text-t1" style={{ fontWeight: 900, letterSpacing: "0.06em" }}>社区故事</h2>
        </div>
        <div role="tablist" aria-label="排序" className="flex items-center gap-[34px]">
          {tab("hot", "最热")}
          {tab("new", "最新")}
          {tab("completion", "完成率", true)}
        </div>
      </div>

      {q.isLoading && (
        <div className="mt-16 grid gap-x-8 gap-y-12" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))" }}>
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="ml-[84px] aspect-[2/3]" />)}
        </div>
      )}
      {!q.isLoading && q.isError && items.length === 0 && (
        <EmptyState title="连接不太顺畅，故事墙暂时打不开"><p className="text-sm text-t3">稍后刷新再试</p></EmptyState>
      )}

      {!q.isLoading && !q.isError && (
        <div className="mt-16 grid items-end gap-x-8 gap-y-12" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))" }}>
          {items.map((c, i) => (
            <div key={c.id} className="relative pl-[84px] rise" style={{ animationDelay: `${Math.min(i, 10) * 80}ms` }}>
              {ranked && (
                <span aria-hidden className="pointer-events-none absolute -bottom-[22px] font-display leading-none"
                  style={{ left: i === 0 ? -4 : -8, fontSize: 190, fontWeight: 700, color: "transparent", WebkitTextStroke: `1px ${i === 0 ? "var(--gold)" : "var(--line-2)"}` }}>
                  {roman(i + 1)}
                </span>
              )}
              <StoryCard card={c} reel={i + 1} highlight={ranked && i === 0} />
            </div>
          ))}
          {items.length < 4 && (
            <a href="#create" className="glass-flat relative ml-[84px] flex aspect-[2/3] flex-col justify-end gap-[18px] p-7"
              style={{ border: "1px dashed var(--line-2)" }}>
              <span aria-hidden className="font-display text-[56px] leading-none text-t4" style={{ fontWeight: 700 }}>{roman(items.length + 1)}</span>
              <span className="font-serif text-2xl leading-normal text-t1" style={{ fontWeight: 900, letterSpacing: "0.04em", fontSize: 24 }}>下一部，<br />可以是你的</span>
              <span className="font-mono text-[11px] text-goldtext" style={{ letterSpacing: "0.2em" }}>写下开场 ›</span>
            </a>
          )}
        </div>
      )}
      <div ref={sentinel} className="h-8" />
      {q.isFetchingNextPage && <div className="mt-6 grid grid-cols-4 gap-8"><Skeleton className="aspect-[2/3]" /></div>}
    </section>
  );
}
