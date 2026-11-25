"use client";
// 首页（界面设计 v4）：应用窗口 + 左侧栏；品牌首屏（字标 + 扇形三联剧照）→ NOW SHOWING → 本周精选 → 创作台（AI 模块）→ 社区故事。
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { FitTitle, Photo } from "@/components/ui/Brand";
import { Modal } from "@/components/ui/Overlay";
import { community } from "@/lib/api";
import { roman } from "@/lib/format";
import type { CommunityCard } from "@/lib/types";
import { CommunityWall } from "./CommunityWall";
import { IdeaInput } from "./IdeaInput";
import { zoomTo } from "./StoryCard";
import { AppFrame } from "./AppFrame";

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
    <AppFrame>
      <main className="relative flex flex-col gap-[18px] px-[30px] pb-10 pt-[26px] fade-in">
        <div className="flex items-center justify-between">
          <span className="text-[13px] text-t3">InPlay / <b className="font-medium text-t1">发现</b></span>
          <a href="#featured" className="btn-glass h-[34px] px-3 text-[13px]">看看本周精选</a>
        </div>
        <BrandHero stills={stills} featured={featured} current={idx} />
        {cur && (
          <Featured list={featured} idx={idx} setIdx={(i) => { setIdx(i); setPaused(true); }} card={cur} />
        )}
        <CreateSection />
        <CommunityWall />
        <Footer />
      </main>
    </AppFrame>
  );
}

type Still = { src: string | null; label: string; id: string | null; title: string };

function BrandHero({ stills, featured, current }: { stills: Still[]; featured: CommunityCard[]; current: number }) {
  const router = useRouter();
  const bg = stills.find((s) => s.src)?.src ?? null;
  return (
    <>
      <section aria-label="InPlay 介绍" className="panel relative grid h-[580px] items-center overflow-hidden !p-0" style={{ gridTemplateColumns: "minmax(0,0.9fr) minmax(0,1.1fr)" }}>
        {/* 背景：第一张剧照大面积虚化，左侧渐变成窗口底色，文字区保持干净 */}
        {bg && (
          <div aria-hidden className="pointer-events-none absolute -inset-10" style={{ backgroundImage: `url(${bg})`, backgroundSize: "cover", backgroundPosition: "center", filter: "blur(46px) saturate(1.15)", opacity: 0.62 }} />
        )}
        <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "linear-gradient(90deg, rgb(var(--scrim-rgb)) 28%, rgba(var(--scrim-rgb),0.5) 58%, rgba(var(--scrim-rgb),0.05))" }} />
        <div className="relative flex flex-col gap-3.5 pl-[52px]">
          <span className="text-xs text-t3">Interactive Story Studio</span>
          <h1 className="m-0 my-1.5 flex items-end text-t1" style={{ lineHeight: 0.82 }}>
            <span style={{ fontSize: 118, fontWeight: 700, letterSpacing: "-7px" }}>In</span>
            <span className="font-logo" style={{ fontSize: 138, fontStyle: "italic", fontWeight: 500, letterSpacing: "-3px", marginLeft: 4 }}>Play</span>
            <i aria-hidden className="mb-[18px] ml-3 h-0 w-0" style={{ borderLeft: "22px solid var(--gold)", borderTop: "14px solid transparent", borderBottom: "14px solid transparent" }} />
          </h1>
          <p className="m-0 text-[30px] font-semibold text-t1" style={{ letterSpacing: "-0.4px" }}>每一幕，都由你决定</p>
          <p className="m-0 text-[15px] text-t2">一句开场，五分钟变成一部可以玩的互动影像。</p>
          <p className="m-0 flex flex-wrap gap-2">
            <span className="chip">互动故事</span><span className="chip on">企业培训</span><span className="chip">品牌宣传</span><span className="chip">文旅导览</span>
          </p>
          <div className="mt-2 flex flex-wrap gap-2.5">
            <a href="#create" className="btn-gold h-12 px-6">
              <span className="text-[15px]">开始创作</span>
              <span className="kbd">CREATE</span>
            </a>
            <a href="#featured" className="btn-glass h-12 px-5 text-[15px]">看看本周精选</a>
          </div>
        </div>
        {/* 三联剧照：扇形叠放；鼠标移到哪一张，那一张转正、上浮、放大到最前面；点击进入游玩 */}
        <div className="reels relative flex h-full items-center justify-center pr-6">
          {stills.map((s, i) => {
            const Tag = s.id ? "button" : "div";
            return (
              <Tag key={i} type={s.id ? "button" : undefined} aria-label={s.id ? `游玩《${s.title}》` : undefined}
                onClick={s.id ? () => router.push(`/play/${s.id}?src=community`) : undefined}
                className={clsx("reel text-left", `r${i + 1}`)}>
                <Photo src={s.src} className="absolute inset-0" position="50% 35%" imgClassName="reel-img" />
                {s.label && (
                  <span className="absolute inset-x-0 bottom-0 flex flex-col gap-0.5 px-4 pb-3.5 pt-11" style={{ background: "linear-gradient(180deg, transparent, rgba(14,19,32,0.82))" }}>
                    <span className="text-[11px]" style={{ color: "rgba(255,255,255,0.72)" }}>REEL {String(i + 1).padStart(2, "0")} · {s.label}</span>
                    {s.id && (
                      <span className="flex items-center justify-between gap-2">
                        <b className="truncate text-[17px] font-semibold text-white">{s.title}</b>
                        <span className="shrink-0 text-xs" style={{ color: "rgba(255,255,255,0.85)" }}>PLAY ›</span>
                      </span>
                    )}
                  </span>
                )}
              </Tag>
            );
          })}
        </div>
      </section>
      {/* NOW SHOWING：和本周精选一致，当前轮播到的那一部加深 */}
      <div className="panel flex h-[54px] items-center gap-[26px] !rounded-[18px] px-5">
        <span className="kicker">NOW SHOWING</span>
        {featured.map((c, i) => (
          <a key={c.id} href="#featured" className="flex min-w-0 items-center gap-2.5">
            <span className="h-7 w-10 shrink-0 overflow-hidden rounded-lg transition-shadow duration-mid" style={{ boxShadow: i === current ? "0 0 0 2px var(--gold)" : undefined }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {c.cover_url && <img src={c.cover_url} alt="" className="photo h-full w-full object-cover" />}
            </span>
            <span className={clsx("truncate text-sm transition-colors duration-mid", i === current ? "font-medium text-t1" : "text-t2")}>{c.title}</span>
          </a>
        ))}
        <span className="flex-1" />
        <a href="#featured" className="flex items-center gap-1.5 text-xs text-t3">
          SCROLL
          <svg aria-hidden width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}><path d="M12 5v14M6 13l6 6 6-6" /></svg>
        </a>
      </div>
    </>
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
    <section id="featured" aria-labelledby="featured-title" className="mt-[22px] flex scroll-mt-6 flex-col gap-[18px]">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-1">
          <span className="kicker">NOW SHOWING</span>
          <h2 id="featured-title" className="m-0 text-[24px] font-semibold text-t1">本周精选</h2>
        </div>
        <span className="slate">社区里最热的作品 · 每周更新 · 2.39:1</span>
      </div>
      <div className="panel grid !p-2.5" style={{ gridTemplateColumns: "minmax(0,1.2fr) minmax(0,1fr)" }}>
        <div ref={coverRef} className="relative h-[440px] overflow-hidden rounded-2xl">
          {list.map((c, i) => (
            <div key={c.id} className="absolute inset-0 transition-opacity ease-cine" style={{ opacity: i === idx ? 1 : 0, transitionDuration: "1600ms" }}>
              <Photo src={c.cover_url} alt={i === idx ? c.title : ""} className="absolute inset-0" position="50% 30%" imgClassName={i === idx ? "kenburns" : undefined} />
            </div>
          ))}
        </div>
        <div key={card.id} className="flex min-w-0 flex-col gap-3 py-[22px] pl-[30px] pr-[26px] fade-in">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="slate">№ {roman(idx + 1)}{card.start_title ? ` · SC.01 ${card.start_title}` : ""}</span>
            {kicker && <span className="rounded-full bg-sunk px-2 py-0.5 text-[11px] font-medium text-t2">{kicker}</span>}
          </div>
          <FitTitle text={card.title} max={34} min={24} />
          {card.logline && <p className="m-0 line-clamp-4 text-sm leading-[1.75] text-t2">{card.logline}</p>}
          <p className="m-0 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-t2">
            <span>约 {card.minutes || 5} 分钟</span>
            {card.nodes ? <span>{card.nodes} 个场景</span> : null}
            {card.endings ? <span>{card.endings} 个结局</span> : null}
          </p>
          <div className="flex flex-wrap gap-2.5">
            <button type="button" onClick={go} className="btn-gold h-11 px-5">
              <span className="text-[15px]">开始游玩</span>
              <span className="kbd">PLAY</span>
              <span className="kbd">ENTER</span>
            </button>
            <button type="button" onClick={() => setDetail(true)} className="btn-glass h-11 px-5 text-sm">作品详情</button>
          </div>
          {cast.length > 0 && (
            <>
              <div className="my-1.5 h-px bg-line" />
              <span className="kicker">CAST</span>
              <div aria-label="登场角色" className="grid grid-cols-2 gap-2.5">
                {cast.slice(0, 3).map((c) => (
                  <div key={c.id} className="flex min-w-0 items-center gap-2.5">
                    <span className="h-9 w-9 shrink-0 overflow-hidden rounded-full bg-bg2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {c.avatar_url && <img src={c.avatar_url} alt={c.name} className="photo h-full w-full object-cover" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-t1">{c.name}</span>
                      <span className="block truncate text-xs text-t3">{c.role}</span>
                    </span>
                  </div>
                ))}
                {more > 0 && <span className="flex items-center text-xs text-t3">+ {more} 位</span>}
              </div>
            </>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2.5">
        <div className="panel grid flex-1 gap-1 !rounded-[18px] !p-[5px]" style={{ gridTemplateColumns: `repeat(${Math.max(1, list.length)}, minmax(0,1fr))` }}>
          {list.map((c, i) => (
            <button key={c.id} type="button" onClick={() => setIdx(i)} aria-current={i === idx ? "true" : undefined}
              className={clsx("flex min-w-0 items-center gap-2.5 rounded-[13px] px-3 py-2 text-left text-sm transition-colors", i === idx ? "bg-on font-medium text-t1 shadow-[var(--on-shadow)]" : "text-t2 hover:text-t1")}>
              <span className="text-xs text-t3">{roman(i + 1)}</span>
              {i !== idx && (
                <span className="h-[22px] w-[34px] shrink-0 overflow-hidden rounded-md">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {c.cover_url && <img src={c.cover_url} alt="" className="photo h-full w-full object-cover" />}
                </span>
              )}
              <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span className="truncate">{c.title}</span>
                {i === idx && (
                  <span aria-hidden className="h-0.5 overflow-hidden rounded-full bg-line2">
                    <span key={`${c.id}-${idx}`} className="block h-full rounded-full bg-gold" style={{ animation: `featured-progress ${ROTATE_MS}ms linear forwards` }} />
                  </span>
                )}
              </span>
            </button>
          ))}
        </div>
        {list.length > 1 && (
          <>
            <button type="button" aria-label="上一部" onClick={() => setIdx((idx - 1 + list.length) % list.length)} className="btn-glass h-9 w-9 text-t2">
              <svg aria-hidden width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}><path d="M15 5l-7 7 7 7" /></svg>
            </button>
            <button type="button" aria-label="下一部" onClick={() => setIdx((idx + 1) % list.length)} className="btn-glass h-9 w-9 text-t2">
              <svg aria-hidden width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}><path d="M9 5l7 7-7 7" /></svg>
            </button>
          </>
        )}
      </div>
      <style>{`@keyframes featured-progress { from { width: 0 } to { width: 100% } }`}</style>

      <Modal open={detail} onClose={() => setDetail(false)} title={card.title} width={560}
        footer={<button type="button" onClick={() => { setDetail(false); go(); }} className="btn-gold h-11 px-6"><span className="text-[15px]">开始游玩</span></button>}>
        <div className="flex flex-col gap-5">
          {card.logline && <p className="m-0 text-base leading-[1.9] text-t2">{card.logline}</p>}
          <p className="m-0 text-xs text-t3">
            约 {card.minutes || 5} 分钟 · {card.nodes} 个场景 · {card.endings} 个结局 · 作者 {card.author}
            {card.cast_count > cast.length ? ` · 共 ${card.cast_count} 位角色` : ""}
          </p>
          {cast.length > 0 && (
            <ul className="m-0 grid list-none grid-cols-2 gap-4 p-0">
              {cast.map((c) => (
                <li key={c.id} className="flex gap-3">
                  <span className="h-[52px] w-[52px] shrink-0 overflow-hidden rounded-[12px] bg-bg2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {c.avatar_url && <img src={c.avatar_url} alt={c.name} className="photo h-full w-full object-cover" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-t1">{c.name} <span className="text-xs font-normal text-t3">{c.role}</span></span>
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

function CreateSection() {
  const steps = ["设定与角色", "分支故事线", "场景画面", "发布与数据"];
  return (
    <section id="create" aria-labelledby="create-title" className="mt-[22px] flex scroll-mt-6 flex-col gap-[18px]">
      <div className="flex flex-col gap-1">
        <span className="kicker">THE WRITERS&apos; ROOM</span>
        <h2 id="create-title" className="m-0 text-[24px] font-semibold text-t1">从一句话，到一部可以玩的故事</h2>
      </div>
      <div className="grid items-start gap-[18px]" style={{ gridTemplateColumns: "minmax(0,0.8fr) minmax(0,1.2fr)" }}>
        <div className="panel flex flex-col gap-4 p-6">
          <p className="m-0 text-sm leading-[1.75] text-t2">InPlay 会整理设定和角色，搭出分支故事线，再为每一幕画出场景。每一步都能停下来改，大约五分钟就可以试玩。</p>
          <ol className="m-0 flex list-none flex-col gap-2 p-0">
            {steps.map((s, i) => (
              <li key={s} className="inset flex items-center justify-between px-4 py-3.5">
                <span className="text-sm font-medium text-t1">{s}</span>
                <span className="text-xs text-t3">{roman(i + 1)}</span>
              </li>
            ))}
          </ol>
        </div>
        <IdeaInput />
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-[18px]">
      <span className="text-sm font-semibold text-t1">InPlay</span>
      <span className="text-xs text-t3">故事由 AI 辅助生成 · 玩家的选择会被匿名记录，用于帮助作者改进故事</span>
    </footer>
  );
}
