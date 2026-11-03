"use client";
// 全部作品（片单，界面设计 8.1）和"我玩过的"（海报网格，"已解锁 2 / 3 个结局"）
import { useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Photo } from "@/components/ui/Brand";
import { EmptyState, Skeleton, Sparkline } from "@/components/ui/Decor";
import { ConfirmDialog } from "@/components/ui/Overlay";
import { analytics, friendly, me, stories } from "@/lib/api";
import { int, pct, roman, timeAgo } from "@/lib/format";
import { refreshStoryLists } from "@/lib/queries";
import type { CommunityCard, MyStory, Overview, Stage } from "@/lib/types";
import { StoryCard } from "../lobby/StoryCard";

type Work = Overview["works"][number];

/** 草稿的创作进度：5 段（设定 / 角色 / 故事线 / 画面 / 发布）和下一步 */
const PROGRESS: Record<Stage, { done: number; next: string }> = {
  idea: { done: 1, next: "确认角色" },
  characters: { done: 1, next: "确认角色" },
  characters_locked: { done: 2, next: "确认故事线" },
  storyline: { done: 2, next: "确认故事线" },
  storyline_confirmed: { done: 3, next: "生成画面" },
  rendered: { done: 4, next: "发布" },
  published: { done: 5, next: "" },
};
const VIS: Record<string, string> = { public: "公开", unlisted: "不公开", delisted: "已下架" };
const WALKOUT_WARN = 0.25;

function Tabs({ tab }: { tab: "works" | "plays" }) {
  const router = useRouter();
  const item = (v: "works" | "plays", label: string) => (
    <button key={v} type="button" role="tab" aria-selected={tab === v} onClick={() => router.replace(v === "works" ? "/dashboard" : "/dashboard?tab=plays")}
      className={clsx("relative py-1.5 text-[13px] transition-colors", tab === v ? "text-t1" : "text-t3 hover:text-t1")} style={{ letterSpacing: "0.22em", fontWeight: 400 }}>
      {label}
      {tab === v && <span aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-gold" />}
    </button>
  );
  return <div role="tablist" aria-label="看板" className="mt-1 flex gap-8">{item("works", "我的作品")}{item("plays", "我玩过的")}</div>;
}

export function DashboardHome() {
  const tab = useSearchParams().get("tab") === "plays" ? "plays" : "works";
  return tab === "plays" ? <MyPlays /> : <WorksOverview />;
}

function Header({ tab, title, kicker, action }: { tab: "works" | "plays"; title: string; kicker: string; action?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-6">
      <div className="flex flex-col gap-4">
        <span className="kicker" style={{ fontSize: 12 }}>{kicker}</span>
        <h1 className="m-0 font-serif text-[56px] leading-none text-t1" style={{ fontWeight: 900, letterSpacing: "0.06em" }}>{title}</h1>
        <Tabs tab={tab} />
      </div>
      {action}
    </header>
  );
}

export function WorksOverview() {
  const ov = useQuery({ queryKey: ["overview"], queryFn: analytics.overview, refetchInterval: 10_000 });
  const mine = useQuery({ queryKey: ["me", "stories"], queryFn: me.stories, staleTime: 0 });
  const qc = useQueryClient();
  const [del, setDel] = useState<MyStory | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const byId = useMemo(() => Object.fromEntries((mine.data ?? []).map((s) => [s.id, s])), [mine.data]);
  const works = ov.data?.works ?? [];
  const drafts = (mine.data ?? []).filter((s) => !s.published);
  const loading = ov.isLoading || mine.isLoading;
  const heroCover = works[0]?.cover_url ?? null;

  async function doDelete() {
    if (!del) return;
    setBusy(true);
    try {
      await stories.remove(del.id);
      setDel(null);
      await refreshStoryLists(qc); // 已发布作品（overview）和草稿（me）都要刷新，社区也要去掉
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative">
      {heroCover && (
        <div aria-hidden className="absolute right-0 top-0 h-[440px] w-[64%] overflow-hidden">
          <Photo src={heroCover} className="absolute inset-0" position="50% 30%" />
          <div className="absolute inset-0" style={{ background: "linear-gradient(to right, rgb(var(--scrim-rgb)) 0%, rgba(var(--scrim-rgb),0.55) 40%, rgba(var(--scrim-rgb),0.35) 100%)" }} />
          <div className="absolute inset-0" style={{ background: "linear-gradient(to bottom, rgba(var(--scrim-rgb),0.6) 0%, rgba(var(--scrim-rgb),0) 30%, rgb(var(--scrim-rgb)) 100%)" }} />
        </div>
      )}
      <main className="relative mx-auto max-w-[1440px] px-16 pb-24 pt-[72px]">
        <Header tab="works" kicker="THE FILMOGRAPHY" title="我的作品"
          action={<Link href="/#create" className="btn-gold h-[54px] px-[26px]"><span className="text-base">写一个新故事</span>
            <span className="font-display text-[10px]" style={{ fontWeight: 700, letterSpacing: "0.3em", opacity: 0.6 }}>NEW</span></Link>} />

        {loading && <Skeleton className="mt-12 h-28" />}
        {!loading && !works.length && !drafts.length && (
          <EmptyState title="你还没有讲过故事" className="mt-12">
            <Link href="/#create" className="text-sm text-goldtext hover:text-goldhi">回到首页，从一句话开始</Link>
          </EmptyState>
        )}

        {!loading && (works.length > 0 || drafts.length > 0) && (
          <>
            <section aria-label="合计" className="glass mt-12 grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", boxShadow: "inset 0 1px 0 var(--glass-hi), 0 24px 60px var(--shadow)" }}>
              {[
                { k: "PLAYS", v: int(ov.data?.totals.plays), u: "次游玩" },
                { k: "AUDIENCE", v: int(ov.data?.totals.players), u: "位玩家" },
                { k: "COMPLETION", v: pct(ov.data?.totals.completion_rate), u: "平均完成率" },
                { k: "TITLES", v: String(works.length), u: `部公开 · ${drafts.length} 部草稿` },
              ].map((x, i) => (
                <div key={x.k} className={clsx("flex flex-col gap-2 px-8 py-[30px]", i > 0 && "border-l border-line")}>
                  <span className="font-display text-[11px] text-t3" style={{ fontWeight: 600, letterSpacing: "0.4em" }}>{x.k}</span>
                  <span className="flex items-baseline gap-3">
                    <span className="font-display text-[52px] leading-none text-t1" style={{ fontWeight: 600 }}>{x.v}</span>
                    <span className="text-[13px] text-t3">{x.u}</span>
                  </span>
                </div>
              ))}
            </section>

            <ol className="m-0 mt-6 list-none p-0">
              {works.map((w, i) => <WorkRow key={w.story_id} w={w} s={byId[w.story_id]} first={i === 0} />)}
              {drafts.map((d, i) => <DraftRow key={d.id} d={d} n={works.length + i + 1} onDelete={() => setDel(d)} />)}
            </ol>
          </>
        )}
      </main>
      <ConfirmDialog open={!!del} onClose={() => { setDel(null); setErr(null); }} title="删除草稿" danger confirmText="删除" busy={busy} onConfirm={doDelete}
        message={err ?? `「${del?.title || "未命名的故事"}」会被删除，无法恢复。`} />
    </div>
  );
}

const ROW = "grid items-center gap-10 border-b border-line py-8";
const ROW_COLS = { gridTemplateColumns: "96px minmax(260px,1.4fr) minmax(360px,1.6fr) 200px auto" };

function WorkRow({ w, s, first }: { w: Work; s?: MyStory; first: boolean }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const link = `${window.location.origin}/play/${w.story_id}?src=link`;
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { window.prompt("复制分享链接", link); }
  };
  const vis = w.visibility ?? s?.visibility ?? "public";
  const meta = [w.nodes ? `${w.nodes} 个场景` : "", w.endings ? `${w.endings} 个结局` : "",
    w.last_played_at ? `最近一局 ${timeAgo(w.last_played_at)}` : "还没有人玩过"].filter(Boolean).join(" · ");
  return (
    <li className={ROW} style={ROW_COLS}>
      <Photo src={w.cover_url} className="h-36 w-24" position="44% 40%" style={{ boxShadow: `0 0 0 1px ${first ? "var(--gold)" : "var(--line-2)"}, 0 18px 40px var(--shadow)` }} />
      <div className="flex min-w-0 flex-col gap-2.5">
        <span className={clsx("flex items-center gap-2.5 font-mono text-[10px]", vis === "public" ? "text-good" : "text-t3")} style={{ letterSpacing: "0.2em" }}>
          <span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ background: vis === "public" ? "var(--moss)" : "var(--text-3)", boxShadow: vis === "public" ? "0 0 8px var(--moss)" : undefined }} />
          {vis === "public" ? "NOW SHOWING" : vis === "unlisted" ? "PRIVATE LINK" : "DELISTED"} · {VIS[vis]} · V{w.version_no}
        </span>
        <Link href={`/dashboard/${w.story_id}`} className="truncate font-serif text-[28px] text-t1 hover:text-goldtext" style={{ fontWeight: 900, letterSpacing: "0.04em" }}>{w.title}</Link>
        <span className="font-mono text-[11px] text-t3" style={{ letterSpacing: "0.06em" }}>{meta}{s?.has_unpublished_changes ? " · 有未发布的修改" : ""}</span>
      </div>
      <dl className="m-0 grid grid-cols-4 gap-4">
        {[
          { k: "PLAYS", v: int(w.plays) },
          { k: "AUDIENCE", v: int(w.players) },
          { k: "FINISH", v: pct(w.completion_rate) },
          // 中途离开率超过四分之一标红
          { k: "WALKOUT", v: pct(w.drop_rate), bad: (w.drop_rate ?? 0) >= WALKOUT_WARN },
        ].map((x) => (
          <div key={x.k}>
            <dt className="font-display text-[10px] text-t3" style={{ fontWeight: 600, letterSpacing: "0.3em" }}>{x.k}</dt>
            <dd className={clsx("m-0 mt-2 font-display text-[30px]", x.bad ? "text-bad" : "text-t1")} style={{ fontWeight: 600 }}>{x.v}</dd>
          </div>
        ))}
      </dl>
      <span title="近 30 天每天游玩"><Sparkline data={w.trend30d} width={200} height={48} /></span>
      <div className="flex flex-col items-end gap-2.5">
        <Link href={`/dashboard/${w.story_id}`} className="btn-glass h-[42px] px-5 text-[13px] !text-goldtext">看板 ›</Link>
        <span className="flex gap-4 font-mono text-[11px] text-t3" style={{ letterSpacing: "0.1em" }}>
          <Link href={`/studio/${w.story_id}`} className="hover:text-t1">工坊</Link>
          <button type="button" onClick={share} className="hover:text-t1">{copied ? "已复制" : "分享"}</button>
        </span>
      </div>
    </li>
  );
}

function DraftRow({ d, n, onDelete }: { d: MyStory; n: number; onDelete: () => void }) {
  const p = PROGRESS[d.stage] ?? PROGRESS.idea;
  return (
    <li className={ROW} style={ROW_COLS}>
      <span aria-hidden className="flex h-36 w-24 items-center justify-center font-display text-[28px] text-t4" style={{ border: "1px dashed var(--line-2)", fontWeight: 700 }}>
        {roman(n)}
      </span>
      <div className="flex min-w-0 flex-col gap-2.5">
        <span className="flex items-center gap-2.5 font-mono text-[10px] text-goldtext" style={{ letterSpacing: "0.2em" }}>
          <span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ boxShadow: "inset 0 0 0 1px var(--gold)" }} />IN PRODUCTION · 草稿
        </span>
        <Link href={`/studio/${d.id}`} className="truncate font-serif text-[28px] text-t2 hover:text-t1" style={{ fontWeight: 900, letterSpacing: "0.04em" }}>{d.title || "未命名的故事"}</Link>
        <span className="font-mono text-[11px] text-t3" style={{ letterSpacing: "0.06em" }}>更新于 {timeAgo(d.updated_at)}</span>
      </div>
      <div className="flex items-center gap-4">
        <ol aria-label="创作进度" className="m-0 flex list-none gap-1.5 p-0">
          {Array.from({ length: 5 }).map((_, i) => (
            <li key={i} className="h-0.5 w-14" style={{ background: i < p.done ? "var(--gold)" : "var(--line-2)", boxShadow: i < p.done ? "0 0 8px var(--gold)" : undefined }} />
          ))}
        </ol>
        <span className="font-mono text-[11px] text-t3" style={{ letterSpacing: "0.06em" }}>{roman(p.done)} / V{p.next ? ` · 下一步：${p.next}` : ""}</span>
      </div>
      <span className="font-mono text-[11px] text-t4">发布后显示数据</span>
      <div className="flex flex-col items-end gap-2.5">
        <Link href={`/studio/${d.id}`} className="btn-glass h-[42px] px-5 text-[13px]">继续创作 ›</Link>
        <button type="button" onClick={onDelete} className="font-mono text-[11px] text-t3 hover:text-bad" style={{ letterSpacing: "0.1em" }}>删除</button>
      </div>
    </li>
  );
}

export function MyPlays() {
  const q = useQuery({ queryKey: ["me", "plays"], queryFn: me.plays });
  return (
    <main className="relative mx-auto max-w-[1440px] px-16 pb-24 pt-[72px]">
      <Header tab="plays" kicker="THE WATCHLIST" title="我玩过的" />
      {q.isLoading && <div className="mt-12 grid grid-cols-5 gap-8">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="aspect-[2/3]" />)}</div>}
      {!q.isLoading && !q.data?.length && (
        <EmptyState title="还没有玩过故事" className="mt-12"><Link href="/" className="text-sm text-goldtext hover:text-goldhi">去首页看看</Link></EmptyState>
      )}
      <div className="mt-12 grid gap-x-8 gap-y-12" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}>
        {q.data?.map((p) => {
          const card: CommunityCard = { id: p.story.id, title: p.story.title, logline: null, cover_url: p.story.cover_url, plays: 0,
            completion_rate: null, minutes: 0, endings: p.endings_total ?? 0, nodes: 0, author: "", published_at: p.last_played_at,
            genre: "", tagline: "", tone: "", start_title: null, cast: [], cast_count: 0, still_url: null };
          return (
            <div key={p.story.id}>
              <StoryCard card={card} href={`/dashboard/plays/${p.story.id}`} stats={false} cta="RECORD" label={`查看《${p.story.title}》的游玩记录`} />
              <p className="mt-3.5 text-sm text-t2">已解锁 <span className="font-display text-base text-goldtext" style={{ fontWeight: 700 }}>{p.endings_reached}</span> / {p.endings_total ?? "—"} 个结局</p>
              <p className="font-mono text-[11px] text-t3">{timeAgo(p.last_played_at)}</p>
            </div>
          );
        })}
      </div>
    </main>
  );
}
