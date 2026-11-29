"use client";
// 全部作品（界面设计 v4：四个统计卡片 + 作品列表面板）和"我玩过的"（卡片网格，"已解锁 2 / 3 个结局"）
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
      className={tab === v ? "" : "hover:text-t1"}>
      {label}
    </button>
  );
  return <div role="tablist" aria-label="看板" className="seg">{item("works", "我的作品")}{item("plays", "我玩过的")}</div>;
}

export function DashboardHome() {
  const tab = useSearchParams().get("tab") === "plays" ? "plays" : "works";
  return tab === "plays" ? <MyPlays /> : <WorksOverview />;
}

function Header({ tab, title, kicker, action }: { tab: "works" | "plays"; title: string; kicker: string; action?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-6">
      <div className="flex flex-col gap-1.5">
        <span className="kicker">{kicker}</span>
        <h1 className="m-0 text-[30px] font-semibold leading-tight text-t1">{title}</h1>
      </div>
      <div className="flex items-center gap-2.5"><Tabs tab={tab} />{action}</div>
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
  const samples = (mine.data ?? []).filter((s) => s.sample);
  const sampleIds = new Set(samples.map((s) => s.id));
  const works = (ov.data?.works ?? []).filter((w) => !sampleIds.has(w.story_id));
  const drafts = (mine.data ?? []).filter((s) => s.mine !== false && !s.published && !s.sample);
  const loading = ov.isLoading || mine.isLoading;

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
    <main className="relative flex flex-col gap-[18px] px-[30px] pb-10 pt-[26px]">
      <Header tab="works" kicker="THE FILMOGRAPHY" title="我的作品"
        action={<Link href="/#create" className="btn-gold h-10 px-4"><span className="text-sm">写一个新故事</span><span className="kbd">NEW</span></Link>} />

      {loading && <Skeleton className="h-28 !rounded-[22px]" />}
      {!loading && !works.length && !drafts.length && !samples.length && (
        <EmptyState title="你还没有讲过故事">
          <Link href="/#create" className="text-sm font-medium text-teal hover:text-t1">回到首页，从一句话开始</Link>
        </EmptyState>
      )}

      {!loading && (works.length > 0 || drafts.length > 0) && (
        <>
          <section aria-label="合计" className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
            {[
              { k: "PLAYS", v: int(ov.data?.totals.plays), u: "次游玩" },
              { k: "AUDIENCE", v: int(ov.data?.totals.players), u: "位玩家" },
              { k: "COMPLETION", v: pct(ov.data?.totals.completion_rate), u: "平均完成率" },
              { k: "TITLES", v: String(works.length), u: `部公开 · ${drafts.length} 部草稿` },
            ].map((x) => (
              <div key={x.k} className="panel flex flex-col gap-1 px-[22px] py-5">
                <span className="kicker">{x.k}</span>
                <span className="num mt-1.5 text-[34px] font-medium leading-none text-t1" style={{ letterSpacing: "-0.03em" }}>{x.v}</span>
                <span className="text-xs text-t3">{x.u}</span>
              </div>
            ))}
          </section>

          <ol className="panel m-0 list-none py-1.5 pl-0 pr-0">
            {works.map((w) => <WorkRow key={w.story_id} w={w} s={byId[w.story_id]} />)}
            {drafts.map((d, i) => <DraftRow key={d.id} d={d} n={works.length + i + 1} onDelete={() => setDel(d)} />)}
          </ol>
        </>
      )}
      {!loading && samples.length > 0 && (
        <section aria-label="样例作品">
          <h2 className="m-0 mb-3 text-lg font-semibold text-t1">样例作品</h2>
          <ol className="panel m-0 list-none py-1.5 pl-0 pr-0">
            {samples.map((d) => <SampleRow key={d.id} d={d} />)}
          </ol>
        </section>
      )}
      <ConfirmDialog open={!!del} onClose={() => { setDel(null); setErr(null); }} title="删除草稿" danger confirmText="删除" busy={busy} onConfirm={doDelete}
        message={err ?? `「${del?.title || "未命名的故事"}」会被删除，无法恢复。`} />
    </main>
  );
}

const ROW = "grid items-center gap-[18px] border-b border-line px-[22px] py-[18px] last:border-b-0";
const ROW_COLS = { gridTemplateColumns: "88px minmax(220px,1.5fr) minmax(280px,1.8fr) 150px 130px" };

function WorkRow({ w, s }: { w: Work; s?: MyStory }) {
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
      <Photo src={w.cover_url} alt={`${w.title}封面`} className="h-[66px] w-[88px] rounded-[14px]" position="44% 40%" />
      <div className="flex min-w-0 flex-col gap-1">
        <span className="flex items-center gap-1.5 text-xs text-t3">
          <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: vis === "public" ? "var(--good)" : vis === "delisted" ? "var(--bad)" : "var(--teal)" }} />
          {vis === "public" ? "NOW SHOWING" : vis === "unlisted" ? "PRIVATE LINK" : "DELISTED"} · {VIS[vis]} · V{w.version_no}
        </span>
        <Link href={`/dashboard/${w.story_id}`} className="truncate text-[17px] font-semibold text-t1 hover:text-teal">{w.title}</Link>
        <span className="text-xs text-t3">{meta}{s?.has_unpublished_changes ? " · 有未发布的修改" : ""}</span>
      </div>
      <dl className="m-0 grid grid-cols-4 gap-2">
        {[
          { k: "PLAYS", v: int(w.plays) },
          { k: "AUDIENCE", v: int(w.players) },
          { k: "FINISH", v: pct(w.completion_rate) },
          // 中途离开率超过四分之一标红
          { k: "WALKOUT", v: pct(w.drop_rate), bad: (w.drop_rate ?? 0) >= WALKOUT_WARN },
        ].map((x) => (
          <div key={x.k}>
            <dt className="text-[10px] text-t3">{x.k}</dt>
            <dd className={clsx("num m-0 text-xl font-medium", x.bad ? "text-bad" : "text-t1")}>{x.v}</dd>
          </div>
        ))}
      </dl>
      <span title="近 30 天每天游玩"><Sparkline data={w.trend30d} width={150} height={42} /></span>
      <div className="flex flex-col items-end gap-1.5">
        <Link href={`/dashboard/${w.story_id}`} className="btn-gold h-[34px] px-3 text-[13px]">看板 ›</Link>
        <span className="flex gap-1.5 text-xs text-t3">
          <Link href={`/studio/${w.story_id}`} className="text-t2 hover:text-t1">工坊</Link>·
          <button type="button" onClick={share} className="text-t2 hover:text-t1">{copied ? "已复制" : "分享"}</button>
        </span>
      </div>
    </li>
  );
}

function DraftRow({ d, n, onDelete }: { d: MyStory; n: number; onDelete: () => void }) {
  const p = PROGRESS[d.stage] ?? PROGRESS.idea;
  return (
    <li className={ROW} style={ROW_COLS}>
      <span aria-hidden className="sunk flex h-[66px] w-[88px] items-center justify-center text-sm text-t3">{roman(n)}</span>
      <div className="flex min-w-0 flex-col gap-1">
        <span className="flex items-center gap-1.5 text-xs text-t3">
          <span aria-hidden className="h-2 w-2 rounded-full bg-warn" />IN PRODUCTION · 草稿
        </span>
        <Link href={`/studio/${d.id}`} className="truncate text-[17px] font-semibold text-t1 hover:text-teal">{d.title || "未命名的故事"}</Link>
        <span className="text-xs text-t3">更新于 {timeAgo(d.updated_at)}</span>
      </div>
      <div className="flex flex-col gap-2">
        <ol aria-label="创作进度" className="m-0 grid list-none grid-cols-5 gap-1 p-0">
          {Array.from({ length: 5 }).map((_, i) => (
            <li key={i} className="h-1.5 rounded-full" style={{ background: i < p.done ? "var(--gold)" : "var(--line)" }} />
          ))}
        </ol>
        <span className="text-xs text-t3">{roman(p.done)} / V{p.next ? ` · 下一步：${p.next}` : ""}</span>
      </div>
      <span className="text-xs text-t3">发布后显示数据</span>
      <div className="flex flex-col items-end gap-1.5">
        <Link href={`/studio/${d.id}`} className="btn-glass h-[34px] px-3 text-[13px]">继续创作 ›</Link>
        <button type="button" onClick={onDelete} className="text-xs text-bad hover:opacity-80">删除</button>
      </div>
    </li>
  );
}

function SampleRow({ d }: { d: MyStory }) {
  return (
    <li className={ROW} style={ROW_COLS}>
      <Photo src={d.cover_url} alt={`${d.title}封面`} className="h-[66px] w-[88px] rounded-[14px]" position="44% 40%" />
      <div className="flex min-w-0 flex-col gap-1">
        <span className="flex items-center gap-1.5 text-xs text-t3">
          <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: "var(--gold)" }} />SAMPLE · 样例
        </span>
        <span className="truncate text-[17px] font-semibold text-t1">{d.title || "未命名的故事"}</span>
        <span className="text-xs text-t3">{d.published ? "可以游玩" : "尚未发布"}</span>
      </div>
      <span className="text-xs text-t3">样例作品供所有用户查看</span>
      <span />
      <div className="flex flex-col items-end gap-1.5">
        {d.published && <Link href={`/play/${d.id}`} className="btn-gold h-[34px] px-3 text-[13px]">去游玩 ›</Link>}
        {d.mine && (
          <span className="flex gap-1.5 text-xs text-t3">
            <Link href={`/studio/${d.id}`} className="text-t2 hover:text-t1">工坊</Link>
            {d.published && <><span>·</span><Link href={`/dashboard/${d.id}`} className="text-t2 hover:text-t1">看板</Link></>}
          </span>
        )}
      </div>
    </li>
  );
}

export function MyPlays() {
  const q = useQuery({ queryKey: ["me", "plays"], queryFn: me.plays });
  return (
    <main className="relative flex flex-col gap-[18px] px-[30px] pb-10 pt-[26px]">
      <Header tab="plays" kicker="THE WATCHLIST" title="我玩过的" />
      {q.isLoading && <div className="grid grid-cols-4 gap-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[300px] !rounded-[22px]" />)}</div>}
      {!q.isLoading && !q.data?.length && (
        <EmptyState title="还没有玩过故事"><Link href="/" className="text-sm font-medium text-teal hover:text-t1">去首页看看</Link></EmptyState>
      )}
      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}>
        {q.data?.map((p) => {
          const card: CommunityCard = { id: p.story.id, title: p.story.title, logline: null, cover_url: p.story.cover_url, plays: 0,
            completion_rate: null, minutes: 0, endings: p.endings_total ?? 0, nodes: 0, author: "", published_at: p.last_played_at,
            genre: "", tagline: "", tone: "", start_title: null, cast: [], cast_count: 0, still_url: null };
          return (
            <div key={p.story.id} className="flex flex-col gap-2">
              <StoryCard card={card} href={`/dashboard/plays/${p.story.id}`} stats={false} cta="RECORD" label={`查看《${p.story.title}》的游玩记录`} />
              <p className="m-0 px-1 text-sm text-t2">已解锁 <span className="num text-base font-semibold text-t1">{p.endings_reached}</span> / {p.endings_total ?? "—"} 个结局
                <span className="ml-2 text-xs text-t3">{timeAgo(p.last_played_at)}</span></p>
            </div>
          );
        })}
      </div>
    </main>
  );
}
