"use client";
// 首页（界面设计第 5 节）：品牌首屏 → 本周精选 → 创作台 → 社区故事。剧照区块通栏、上下渐隐，滚动时画面连续。
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { FitTitle, LogoMark, Photo, Wordmark } from "@/components/ui/Brand";
import { Modal } from "@/components/ui/Overlay";
import { community } from "@/lib/api";
import { roman } from "@/lib/format";
import type { CommunityCard } from "@/lib/types";
import { CommunityWall } from "./CommunityWall";
import { IdeaInput } from "./IdeaInput";
import { zoomTo } from "./StoryCard";
import { TopBar } from "./TopBar";

const ROTATE_MS = 12_000;

export function Home({ hot: initial }: { hot: CommunityCard[] }) {
  // 精选、NOW SHOWING、三联剧照和下面的社区墙用同一份"最热"数据：服务端取的只作首屏初值，打开页面和切回标签页时
  // 重新取；删除、发布、改可见性后 refreshStoryLists 也会刷新它（key 以 community 开头）
  const q = useQuery({
    queryKey: ["community", "featured"],
    queryFn: async () => (await community.list("hot", 0, 6)).items,
    initialData: initial, initialDataUpdatedAt: 0, refetchOnWindowFocus: true, staleTime: 15_000,
  });
  const hot = q.data;
  const featured = hot.slice(0, 3);
  const [idx, setIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  // 精选变少（例如有作品下架）时，当前位置退回第一部
  useEffect(() => { if (idx >= featured.length) setIdx(0); }, [idx, featured.length]);
  // 从别的页面跳过来带着 #community / #create / #featured（例如发布成功页的"去社区看看"）：Next 跨页跳转不一定会滚到锚点，这里补上
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!["community", "create", "featured"].includes(id)) return;
    const t = setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: "start" }), 80);
    return () => clearTimeout(t);
  }, []);
  const cur = featured[idx] ?? featured[0];

  // 精选每 12 秒换一部；系统开启"减少动态效果"时不自动轮换
  useEffect(() => {
    if (featured.length < 2 || paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(() => setIdx((i) => (i + 1) % featured.length), ROTATE_MS);
    return () => clearTimeout(t);
  }, [idx, featured.length, paused]);

  // 三联剧照：和本周精选同样的前 3 部，各放一张封面；作品不足 3 部时，用第一部的另一张场景图补位。
  // 标签是类型（旧作品没有类型就用片名）
  const stills = useMemo(() => {
    const label = (c: CommunityCard) => c.genre || c.title;
    const list: Still[] = featured.map((c) => ({ src: c.cover_url, label: label(c), id: c.id, title: c.title }));
    const first = featured[0];
    if (list.length < 3 && first?.still_url)
      list.splice(1, 0, { src: first.still_url, label: label(first), id: first.id, title: first.title });
    while (list.length < 3) list.push({ src: null, label: "", id: null, title: "" });
    return list.slice(0, 3);
  }, [featured]);

  return (
    <main className="relative overflow-hidden fade-in">
      <TopBar overlay />
      <BrandHero stills={stills} featured={featured} current={idx} />
      {cur && (
        <Featured list={featured} idx={idx} setIdx={(i) => { setIdx(i); setPaused(true); }} card={cur} />
      )}
      <CreateSection still={stills[1]?.src ?? stills[0]?.src ?? null} />
      <CommunityWall />
      <Footer />
    </main>
  );
}

type Still = { src: string | null; label: string; id: string | null; title: string };

function BrandHero({ stills, featured, current }: { stills: Still[]; featured: CommunityCard[]; current: number }) {
  const router = useRouter();
  const [hover, setHover] = useState<number | null>(null);
  return (
    <section aria-label="InPlay 介绍" className="relative h-[820px] overflow-hidden">
      {/* 三联剧照：鼠标移到哪一幕，那一幕就展开、提亮，其他两幕让开；点击进入游玩 */}
      <div className="absolute bottom-0 left-[40%] right-0 top-0 flex gap-1.5" onMouseLeave={() => setHover(null)}>
        {stills.map((s, i) => {
          const on = hover === i;
          const Tag = s.id ? "button" : "div";
          return (
            <Tag key={i} type={s.id ? "button" : undefined} aria-label={s.id ? `游玩《${s.title}》` : undefined}
              onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)}
              onClick={s.id ? () => router.push(`/play/${s.id}?src=community`) : undefined}
              className={clsx("group relative min-w-0 overflow-hidden text-left outline-none", s.id && "cursor-pointer")}
              style={{ marginTop: i * 64, flexGrow: on ? 2.3 : hover === null ? 1 : 0.75, flexBasis: 0,
                transition: "flex-grow 700ms cubic-bezier(0.2, 0.7, 0.2, 1)" }}>
              <Photo src={s.src} className="absolute inset-0" position="50% 35%"
                imgClassName="transition-[transform,filter] duration-[900ms] ease-out"
                style={{ transform: on ? "scale(1.04)" : "scale(1)", filter: on ? "brightness(1.12)" : hover !== null ? "brightness(0.7)" : undefined,
                  transition: "transform 900ms ease-out, filter 700ms ease-out" }} />
              {s.label && (
                <span className="absolute bottom-[132px] left-4 right-4 z-20 flex flex-col gap-2">
                  <span className="font-mono text-[10px]" style={{ letterSpacing: "0.16em", color: "#d9d0bf" }}>
                    REEL {String(i + 1).padStart(2, "0")} · {s.label}
                  </span>
                  {s.id && (
                    <span className="flex items-center gap-3 transition-[opacity,transform] duration-500"
                      style={{ opacity: on ? 1 : 0, transform: on ? "translateY(0)" : "translateY(8px)" }}>
                      <span className="truncate font-serif text-[22px] text-[#f3ecdf]" style={{ fontWeight: 900, letterSpacing: "0.06em", textShadow: "0 2px 12px rgba(0,0,0,0.6)" }}>{s.title}</span>
                      <span className="shrink-0 font-display text-[11px] text-[#e3c27f]" style={{ fontWeight: 700, letterSpacing: "0.3em" }}>PLAY ›</span>
                    </span>
                  )}
                </span>
              )}
              <span aria-hidden className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-500"
                style={{ opacity: on ? 1 : 0, boxShadow: "inset 0 0 0 1px rgba(201,163,91,0.55)" }} />
            </Tag>
          );
        })}
      </div>
      <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "linear-gradient(to right, rgb(var(--scrim-rgb)) 0%, rgb(var(--scrim-rgb)) 40%, rgba(var(--scrim-rgb),0.55) 52%, rgba(var(--scrim-rgb),0.1) 72%, rgba(var(--scrim-rgb),0.25) 100%)" }} />
      <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "linear-gradient(to bottom, rgba(var(--scrim-rgb),0.85) 0%, rgba(var(--scrim-rgb),0) 16%, rgba(var(--scrim-rgb),0) 58%, rgb(var(--scrim-rgb)) 100%)" }} />

      <div className="absolute left-16 top-[168px] flex max-w-[640px] flex-col gap-[22px]">
        <div className="flex items-center gap-4">
          <span className="kicker" style={{ fontSize: 12 }}>INTERACTIVE STORY STUDIO</span>
          <span aria-hidden className="h-px w-14 bg-gold" />
        </div>
        <h1 className="m-0 flex items-center gap-[18px] text-t1">
          <LogoMark size={60} glow />
          <span className="font-logo" style={{ fontSize: 96, fontWeight: 700, lineHeight: 1, letterSpacing: "0.03em" }}>InPlay</span>
        </h1>
        <p className="m-0 mt-1.5 font-serif text-[40px] text-t1" style={{ fontWeight: 900, letterSpacing: "0.12em" }}>每一幕，都由你决定</p>
        <div aria-hidden className="flare w-[560px] max-w-full" />
        <p className="m-0 max-w-[560px] text-md text-t2">写下一句开场，InPlay 为你整理角色、搭好分支剧情、画出每一幕场景，五分钟变成一部可以玩的互动影像。发布之后，每位玩家的选择都会回到你的看板上。</p>
        <p className="m-0 flex flex-wrap gap-x-[26px] gap-y-2 font-mono text-xs text-t3" style={{ letterSpacing: "0.14em" }}>
          <span>互动故事</span><span>企业培训</span><span>品牌宣传</span><span>文旅导览</span>
        </p>
        <div className="mt-2 flex flex-wrap gap-3.5">
          <a href="#create" className="btn-gold h-14 pl-[30px] pr-[22px]">
            <span className="text-lg">开始创作</span>
            <span className="font-display text-[11px]" style={{ fontWeight: 700, letterSpacing: "0.3em", opacity: 0.6 }}>CREATE</span>
          </a>
          <a href="#featured" className="btn-glass h-14 px-[26px] text-[15px]" style={{ boxShadow: "inset 0 1px 0 var(--glass-hi), 0 14px 34px var(--shadow)" }}>看看本周精选</a>
        </div>
      </div>

      {/* z-[25]：盖住剧照悬停时的金边（z-10）和标签（z-20），但仍在固定顶栏（z-30）下面 */}
      <div className="glass absolute bottom-[22px] left-12 right-12 z-[25] flex h-[72px] items-center gap-10 px-[26px]"
        style={{ boxShadow: "inset 0 1px 0 var(--glass-hi), 0 24px 60px var(--shadow)" }}>
        <span className="kicker">NOW SHOWING</span>
        {/* 和本周精选一致：精选里的全部作品，金边跟着精选当前轮播到的那一部走 */}
        {featured.map((c, i) => (
          <a key={c.id} href="#featured" className="flex min-w-0 items-center gap-3.5">
            <span className="h-8 w-14 shrink-0 overflow-hidden transition-shadow duration-mid" style={{ boxShadow: `0 0 0 1px ${i === current ? "var(--gold)" : "var(--line-2)"}` }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {c.cover_url && <img src={c.cover_url} alt="" className="photo h-full w-full object-cover" />}
            </span>
            <span className={clsx("truncate font-serif text-[15px] transition-colors duration-mid", i === current ? "text-t1" : "text-t2")} style={{ fontWeight: 700 }}>{c.title}</span>
          </a>
        ))}
        <span className="flex-1" />
        <a href="#featured" className="flex items-center gap-2.5 font-mono text-[11px] text-t3" style={{ letterSpacing: "0.2em" }}>
          SCROLL
          <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.25}><path d="M12 5v14M6 13l6 6 6-6" /></svg>
        </a>
      </div>
    </section>
  );
}

function Featured({ list, idx, setIdx, card }: { list: CommunityCard[]; idx: number; setIdx: (i: number) => void; card: CommunityCard }) {
  const router = useRouter();
  const coverRef = useRef<HTMLDivElement>(null);
  const [detail, setDetail] = useState(false);
  const cast = card.cast ?? [];
  const more = Math.max(0, (card.cast_count ?? cast.length) - 3);
  const go = () => zoomTo(coverRef.current, card.cover_url, `/play/${card.id}?src=community`, router.push);
  // 设计：类型 · 英文副标题（例如"留学 · A STORY OF ARRIVAL"）；旧作品没有这两项时用基调
  const kicker = [card.genre, card.tagline?.toUpperCase()].filter(Boolean).join(" · ") || card.tone;

  return (
    <section id="featured" aria-labelledby="featured-title" className="relative h-[900px] overflow-hidden">
      <div ref={coverRef} className="absolute bottom-0 left-[22%] right-0 top-0">
        {list.map((c, i) => (
          <div key={c.id} className="absolute inset-0 transition-opacity ease-cine" style={{ opacity: i === idx ? 1 : 0, transitionDuration: "1600ms" }}>
            <Photo src={c.cover_url} alt={i === idx ? c.title : ""} className="absolute inset-0" position="50% 30%" imgClassName={i === idx ? "kenburns" : undefined} />
          </div>
        ))}
      </div>
      <div aria-hidden className="absolute inset-0" style={{ background: "linear-gradient(to right, rgb(var(--scrim-rgb)) 0%, rgb(var(--scrim-rgb)) 24%, rgba(var(--scrim-rgb),0.82) 36%, rgba(var(--scrim-rgb),0.08) 62%, rgba(var(--scrim-rgb),0.3) 100%)" }} />
      <div aria-hidden className="absolute inset-0" style={{ background: "linear-gradient(to bottom, rgb(var(--scrim-rgb)) 0%, rgba(var(--scrim-rgb),0) 24%, rgba(var(--scrim-rgb),0) 66%, rgb(var(--scrim-rgb)) 100%)" }} />

      <div className="absolute left-16 right-16 top-[104px] flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-3">
          <span className="kicker" style={{ fontSize: 12 }}>NOW SHOWING</span>
          <h2 id="featured-title" className="m-0 font-serif text-2xl text-t1" style={{ fontWeight: 900, letterSpacing: "0.06em" }}>本周精选</h2>
        </div>
        <span className="slate">社区里最热的作品 · 每周更新 · 2.39:1</span>
      </div>

      <div key={card.id} className="absolute bottom-[170px] left-16 flex w-[600px] flex-col gap-[18px] fade-in">
        <span className="slate">№ {roman(idx + 1)}{card.start_title ? ` · SC.01 ${card.start_title}` : ""}</span>
        {kicker && <span className="kicker">{kicker}</span>}
        <FitTitle text={card.title} max={84} />
        <div aria-hidden className="flare w-[440px]" />
        {card.logline && <p className="m-0 text-base leading-[1.9] text-t2">{card.logline}</p>}
        <p className="m-0 flex flex-wrap gap-x-[22px] gap-y-2 font-mono text-xs text-t3" style={{ letterSpacing: "0.12em" }}>
          <span>约 {card.minutes || 5} 分钟</span>
          {card.nodes ? <span>{card.nodes} 个场景</span> : null}
          {card.endings ? <span>{card.endings} 个结局</span> : null}
        </p>
        <div className="mt-1.5 flex flex-wrap gap-3.5">
          <button type="button" onClick={go} className="btn-gold h-[54px] pl-[30px] pr-[22px]">
            <span className="text-[17px]">开始游玩</span>
            <span className="font-display text-[11px]" style={{ fontWeight: 700, letterSpacing: "0.3em", opacity: 0.6 }}>PLAY</span>
            <span className="kbd">ENTER</span>
          </button>
          <button type="button" onClick={() => setDetail(true)} className="btn-glass h-[54px] px-6 text-sm">作品详情</button>
        </div>
      </div>

      {cast.length > 0 && (
        <aside aria-label="登场角色" className="glass absolute bottom-[170px] right-16 flex flex-col items-end gap-3 px-[18px] pb-3.5 pt-[18px] fade-in"
          style={{ boxShadow: "inset 0 1px 0 var(--glass-hi), 0 24px 60px var(--shadow)" }}>
          <span className="kicker">CAST</span>
          {cast.slice(0, 3).map((c, i) => (
            <div key={c.id} className="flex items-center gap-3">
              <span className="text-right">
                <span className="block font-serif text-sm text-t1" style={{ fontWeight: 700 }}>{c.name}</span>
                <span className="font-mono text-[10px] text-t3" style={{ letterSpacing: "0.12em" }}>{c.role}</span>
              </span>
              <span className="h-[68px] w-[52px] overflow-hidden" style={{ boxShadow: `0 0 0 1px ${i === 0 ? "var(--gold)" : "var(--line-2)"}` }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {c.avatar_url && <img src={c.avatar_url} alt={c.name} className="photo h-full w-full object-cover" />}
              </span>
            </div>
          ))}
          {more > 0 && <span className="font-mono text-[10px] text-t3" style={{ letterSpacing: "0.14em" }}>+ {more} 位</span>}
        </aside>
      )}

      <div className="absolute bottom-14 left-16 right-16 flex items-center gap-11 border-t border-line pt-6">
        {list.map((c, i) => (
          <button key={c.id} type="button" onClick={() => setIdx(i)} aria-current={i === idx ? "true" : undefined}
            className="flex min-w-[260px] items-center gap-4 text-left">
            <span className={clsx("font-display text-[22px]", i === idx ? "text-goldtext" : "text-t4")} style={{ fontWeight: 700 }}>{roman(i + 1)}</span>
            {i !== idx && (
              <span className="h-9 w-16 overflow-hidden" style={{ boxShadow: "0 0 0 1px var(--line-2)" }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {c.cover_url && <img src={c.cover_url} alt="" className="photo h-full w-full object-cover" />}
              </span>
            )}
            <span className="flex flex-1 flex-col gap-2">
              <span className={clsx("font-serif text-[15px]", i === idx ? "text-t1" : "text-t2")} style={{ fontWeight: 700 }}>{c.title}</span>
              {i === idx && (
                <span aria-hidden className="h-px bg-line2">
                  <span key={`${c.id}-${idx}`} className="block h-full bg-gold" style={{ boxShadow: "0 0 8px var(--gold)", animation: `featured-progress ${ROTATE_MS}ms linear forwards` }} />
                </span>
              )}
            </span>
          </button>
        ))}
        <span className="flex-1" />
        {list.length > 1 && (
          <div className="flex gap-2">
            <button type="button" aria-label="上一部" onClick={() => setIdx((idx - 1 + list.length) % list.length)} className="btn-glass h-11 w-11 text-t2">
              <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.25}><path d="M15 5l-7 7 7 7" /></svg>
            </button>
            <button type="button" aria-label="下一部" onClick={() => setIdx((idx + 1) % list.length)} className="btn-glass h-11 w-11 text-t2">
              <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.25}><path d="M9 5l7 7-7 7" /></svg>
            </button>
          </div>
        )}
      </div>
      <style>{`@keyframes featured-progress { from { width: 0 } to { width: 100% } }`}</style>

      <Modal open={detail} onClose={() => setDetail(false)} title={card.title} width={560}
        footer={<button type="button" onClick={() => { setDetail(false); go(); }} className="btn-gold h-11 px-6"><span className="text-[15px]">开始游玩</span></button>}>
        <div className="flex flex-col gap-5">
          {card.logline && <p className="m-0 text-base leading-[1.9] text-t2">{card.logline}</p>}
          <p className="m-0 font-mono text-xs text-t3" style={{ letterSpacing: "0.12em" }}>
            约 {card.minutes || 5} 分钟 · {card.nodes} 个场景 · {card.endings} 个结局 · 作者 {card.author}
            {card.cast_count > cast.length ? ` · 共 ${card.cast_count} 位角色` : ""}
          </p>
          {cast.length > 0 && (
            <ul className="m-0 grid list-none grid-cols-2 gap-4 p-0">
              {cast.map((c) => (
                <li key={c.id} className="flex gap-3">
                  <span className="h-[60px] w-[46px] shrink-0 overflow-hidden" style={{ boxShadow: "0 0 0 1px var(--line-2)" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {c.avatar_url && <img src={c.avatar_url} alt={c.name} className="photo h-full w-full object-cover" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-serif text-sm text-t1" style={{ fontWeight: 700 }}>{c.name} <span className="font-mono text-[10px] text-t3">{c.role}</span></span>
                    {c.bio && <span className="line-clamp-2 text-xs text-t2">{c.bio}</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Modal>
    </section>
  );
}

function CreateSection({ still }: { still: string | null }) {
  const steps = ["设定与角色", "分支故事线", "场景画面", "发布与数据"];
  return (
    <div className="relative overflow-hidden border-y border-line bg-bg1">
      {/* 背景剧照固定高度：创作台内容变高（预览、高级设置展开）时图片不跟着缩放，只在底部淡出 */}
      <div aria-hidden className="absolute right-0 top-0 h-[860px] w-[58%]">
        <Photo src={still} className="absolute inset-0" position="60% 40%" />
        <div className="absolute inset-0" style={{ background: "linear-gradient(to right, var(--bg-1) 0%, rgba(var(--scrim-rgb),0.55) 45%, rgba(var(--scrim-rgb),0.25) 100%)" }} />
        <div className="absolute inset-x-0 bottom-0 h-40" style={{ background: "linear-gradient(to bottom, transparent, var(--bg-1))" }} />
      </div>
      <section id="create" aria-labelledby="create-title" className="relative mx-auto grid max-w-[1440px] scroll-mt-20 items-start gap-x-24 gap-y-16 px-16 pb-28 pt-[120px]"
        style={{ gridTemplateColumns: "repeat(auto-fit, minmax(420px, 1fr))" }}>
        <div className="flex flex-col gap-7">
          <span className="kicker" style={{ fontSize: 12 }}>THE WRITERS&apos; ROOM</span>
          <h2 id="create-title" className="m-0 font-serif text-[48px] leading-[1.32] text-t1" style={{ fontWeight: 900, letterSpacing: "0.04em" }}>
            从一句话，<br />到一部可以玩的故事
          </h2>
          <p className="m-0 max-w-[460px] text-base leading-[1.9] text-t2">InPlay 会整理设定和角色，搭出分支故事线，再为每一幕画出场景。每一步都能停下来改，大约五分钟就可以试玩。</p>
          <ol className="m-0 mt-3.5 grid list-none grid-cols-4 border-t border-line2 p-0">
            {steps.map((s, i) => (
              <li key={s} className="flex flex-col gap-1.5 pr-3 pt-[18px]">
                <span className="font-display text-xl text-goldtext" style={{ fontWeight: 700 }}>{roman(i + 1)}</span>
                <span className="text-sm text-t1" style={{ fontWeight: 400 }}>{s}</span>
              </li>
            ))}
          </ol>
        </div>
        <IdeaInput />
      </section>
    </div>
  );
}

function Footer() {
  return (
    <footer className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 border-t border-line px-16 pb-[52px] pt-9">
      <Wordmark size={18} href={null} className="!text-t2" />
      <span className="font-mono text-[11px] text-t3" style={{ letterSpacing: "0.1em" }}>故事由 AI 辅助生成 · 玩家的选择会被匿名记录，用于帮助作者改进故事</span>
    </footer>
  );
}
