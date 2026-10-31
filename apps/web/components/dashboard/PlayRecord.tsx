"use client";
// 我玩过的 · 单个故事的游玩记录：完整的故事地图（走过的场景和选择高亮，没去过的显示为未解锁）、结局图鉴、每一局的记录
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { Photo } from "@/components/ui/Brand";
import { EmptyState, LoadingRing } from "@/components/ui/Decor";
import { community, play } from "@/lib/api";
import { duration, roman, timeAgo } from "@/lib/format";
import { layout, NODE_H, NODE_W } from "@/lib/graph/layout";
import * as E from "@/lib/player/engine";
import type { PlayProgress } from "@/lib/types";

const TONE: Record<string, { label: string; c: string; txt: string }> = {
  good: { label: "GOOD · 好结局", c: "var(--moss)", txt: "text-good" },
  bad: { label: "BAD · 坏结局", c: "var(--ember)", txt: "text-bad" },
  neutral: { label: "OPEN · 中性结局", c: "var(--text-3)", txt: "text-t2" },
};
const STATUS: Record<string, string> = { completed: "到达结局", abandoned: "重新开始了", dropped: "中途离开", playing: "还没玩完" };

function Section({ kicker, title, aside, children }: { kicker: string; title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="border-b border-line pb-[52px] pt-16">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-3">
          <span className="kicker">{kicker}</span>
          <h2 className="m-0 font-serif text-[30px] text-t1" style={{ fontWeight: 900, letterSpacing: "0.06em" }}>{title}</h2>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** 完整的故事地图：走过的场景金色描边、显示标题；没去过的变暗、标题藏起来；走过的选择是金色线 */
function RecordMap({ g, progress }: { g: E.PlayableGraph; progress: PlayProgress }) {
  const pos = useMemo(() => layout(g.nodes.map((n) => ({ id: n.id })), g.edges.map((e) => ({ from_node: e.from, to_node: e.to }))), [g]);
  const seen = new Set(progress.visited_nodes), walked = new Set(progress.visited_edges), unlocked = new Set(progress.endings);
  const xs = Object.values(pos).map((p) => p.x), ys = Object.values(pos).map((p) => p.y);
  const minX = Math.min(...xs) - 40, minY = Math.min(...ys) - 40;
  const w = Math.max(...xs) + NODE_W + 40 - minX, h = Math.max(...ys) + NODE_H + 40 - minY;
  return (
    <div className="overflow-x-auto border border-line bg-bg1 p-4" style={{ boxShadow: "inset 0 1px 0 var(--glass-hi)" }}>
      <svg role="img" aria-label={`故事地图：去过 ${seen.size} / ${g.nodes.length} 个场景`} viewBox={`${minX} ${minY} ${w} ${h}`}
        className="block h-auto w-full" style={{ minWidth: Math.min(w, 960), maxHeight: 640 }}>
        {g.edges.map((e) => {
          const a = pos[e.from], b = pos[e.to];
          if (!a || !b) return null;
          const x1 = a.x + NODE_W, y1 = a.y + NODE_H / 2, x2 = b.x, y2 = b.y + NODE_H / 2, mx = (x1 + x2) / 2;
          const on = walked.has(e.id);
          return <path key={e.id} d={`M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`} fill="none"
            style={{ stroke: on ? "var(--gold)" : "var(--line-2)", strokeWidth: on ? 3 : 1.2, strokeDasharray: on ? undefined : "4 5",
              filter: on ? "drop-shadow(0 0 4px var(--gold))" : undefined }} />;
        })}
        {g.nodes.map((n) => {
          const p = pos[n.id];
          if (!p) return null;
          const on = seen.has(n.id);
          const end = n.is_ending;
          const t = TONE[n.ending_type ?? "neutral"] ?? TONE.neutral;
          const stroke = !on ? "var(--line)" : end && unlocked.has(n.id) ? t.c : "var(--gold)";
          return (
            <g key={n.id} transform={`translate(${p.x},${p.y})`} opacity={on ? 1 : 0.55}>
              <rect width={NODE_W} height={NODE_H} rx={2} style={{ fill: on ? "var(--bg-2)" : "var(--bg-0)", stroke, strokeWidth: on ? 2 : 1 }} />
              {end && <rect width={NODE_W} height={4} style={{ fill: on ? t.c : "var(--line-2)" }} />}
              <text x={16} y={30} fontFamily="IBM Plex Mono, monospace" fontSize={13} style={{ fill: "var(--text-3)", letterSpacing: "0.12em" }}>
                {end ? (on ? t.label.split(" · ")[0] + " ENDING" : "ENDING") : n.id === g.start_node ? "START" : on ? "VISITED" : "LOCKED"}
              </text>
              <text x={16} y={66} fontFamily="'Noto Serif SC', serif" fontSize={22} fontWeight={700} style={{ fill: on ? "var(--text-1)" : "var(--text-4)" }}>
                {on ? (Array.from(n.title).length > 8 ? Array.from(n.title).slice(0, 8).join("") + "…" : n.title) : "？？？"}
              </text>
              <text x={16} y={94} fontFamily="'Noto Sans SC', sans-serif" fontSize={13} style={{ fill: "var(--text-3)" }}>
                {on ? (end ? "已解锁" : "去过") : "未解锁"}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function PlayRecord({ storyId }: { storyId: string }) {
  const pq = useQuery({ queryKey: ["playable", storyId], queryFn: () => play.get(storyId), retry: false });
  const rq = useQuery({ queryKey: ["progress", storyId], queryFn: () => play.progress(storyId) });
  const cq = useQuery({ queryKey: ["community-card", storyId], queryFn: () => community.get(storyId), retry: false });
  const g = useMemo(() => (pq.data ? E.fromPublished(pq.data.graph) : null), [pq.data]);

  if (pq.isError)
    return <EmptyState className="py-40" title="这个故事已经下架，或者不存在"><Link href="/dashboard?tab=plays" className="text-sm text-goldtext">返回我玩过的</Link></EmptyState>;
  if (!g || !rq.data)
    return <div className="flex flex-col items-center gap-4 py-48"><LoadingRing size={48} /><span className="text-sm text-t3">正在载入游玩记录…</span></div>;

  const pr = rq.data;
  const endings = g.nodes.filter((n) => n.is_ending);
  const unlocked = new Set(pr.endings);
  const last = pr.sessions[0];
  const unfinished = last && last.status === "playing";
  const nodeTitle = (id: string | null) => (id ? g.nodes.find((n) => n.id === id)?.title ?? "（旧版本的场景）" : "");
  const cover = cq.data?.cover_url ?? g.nodes.find((n) => n.id === g.start_node)?.image_url ?? null;

  return (
    <div>
      {/* —— 横幅 —— */}
      <header className="relative h-[320px] overflow-hidden border-b border-line">
        <div className="absolute bottom-0 left-[42%] right-0 top-0"
          style={{ maskImage: "linear-gradient(to right, transparent, #000 28%)", WebkitMaskImage: "linear-gradient(to right, transparent, #000 28%)" }}>
          <Photo src={cover} className="absolute inset-0" position="50% 28%" />
        </div>
        <div aria-hidden className="absolute inset-0" style={{ background: "linear-gradient(to bottom, rgba(var(--scrim-rgb),0) 40%, rgba(var(--scrim-rgb),0.92) 100%)" }} />
        <div className="absolute bottom-11 left-16 right-16 flex flex-wrap items-end justify-between gap-8">
          <div className="flex min-w-0 flex-col gap-3.5">
            <p className="m-0 font-display text-[11px] text-t3" style={{ fontWeight: 600, letterSpacing: "0.4em" }}>
              <Link href="/dashboard?tab=plays" className="hover:text-t1">MY RECORD</Link> <span aria-hidden>/</span> <span className="text-goldtext">游玩记录</span>
            </p>
            <h1 className="m-0 truncate font-serif text-[58px] text-t1" style={{ fontWeight: 900, letterSpacing: "0.05em" }}>{g.story.title}</h1>
            <p className="m-0 flex flex-wrap gap-x-[22px] gap-y-2 font-mono text-xs text-t3" style={{ letterSpacing: "0.1em" }}>
              <span>已解锁 {unlocked.size} / {endings.length} 个结局</span>
              <span>去过 {pr.visited_nodes.length} / {g.nodes.length} 个场景</span>
              <span>玩了 {pr.sessions.length} 局</span>
              {last && <span>最近一局 {timeAgo(last.started_at)}</span>}
            </p>
          </div>
          <div className="flex gap-3">
            <Link href="/dashboard?tab=plays" className="btn-glass h-11 gap-2 px-5 text-sm"><ArrowLeft size={15} strokeWidth={1.5} />我玩过的</Link>
            <Link href={`/play/${storyId}?src=direct`} className="btn-gold h-11 px-6"><span className="text-[15px]">{unfinished ? "继续游玩" : "再玩一次"}</span></Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-16 pb-24">
        <Section kicker="THE MAP · 故事地图" title="你走过的路"
          aside={
            <span className="flex items-center gap-5 font-mono text-[11px] text-t3" style={{ letterSpacing: "0.08em" }}>
              <span className="flex items-center gap-2"><span className="h-0.5 w-6 bg-gold" style={{ boxShadow: "0 0 6px var(--gold)" }} />走过的选择</span>
              <span className="flex items-center gap-2"><span className="h-3 w-4 border-2 border-gold" />去过的场景</span>
              <span className="flex items-center gap-2"><span className="h-3 w-4 border border-line opacity-60" />未解锁</span>
            </span>
          }>
          <RecordMap g={g} progress={pr} />
        </Section>

        <Section kicker="THE ENDINGS · 结局图鉴" title={`已解锁 ${unlocked.size} / ${endings.length}`}>
          <div className="grid gap-6" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
            {endings.map((n, i) => {
              const on = unlocked.has(n.id);
              const t = TONE[n.ending_type ?? "neutral"] ?? TONE.neutral;
              return (
                <article key={n.id} className={clsx("relative flex h-[200px] flex-col justify-end overflow-hidden bg-bg1 p-6", !on && "border border-dashed border-line2")}
                  style={on ? { boxShadow: "0 0 0 1px var(--line), 0 24px 60px var(--shadow)" } : undefined}>
                  {on && <Photo src={n.image_url} className="absolute inset-0" grayscale={n.ending_type === "bad"} position="50% 40%" />}
                  {on && <span className="absolute inset-0" style={{ background: "linear-gradient(to bottom, rgba(7,8,10,0.1) 30%, rgba(7,8,10,0.9) 100%)" }} />}
                  {!on && <span className="absolute left-6 top-5 font-display text-[40px] text-t4" style={{ fontWeight: 700 }}>{roman(i + 1)}</span>}
                  <span className={clsx("relative font-mono text-[10px]", on ? t.txt : "text-t3")} style={{ letterSpacing: "0.2em" }}>{on ? `${roman(i + 1)} · ${t.label}` : "LOCKED · 未解锁"}</span>
                  <h3 className="relative m-0 mt-2 truncate font-serif text-[22px]" style={{ fontWeight: 900, letterSpacing: "0.04em", color: on ? "#f3ecdf" : "var(--text-3)" }}>
                    {on ? n.title : "还没走到这里"}
                  </h3>
                </article>
              );
            })}
          </div>
        </Section>

        <Section kicker="PLAY LOG · 游玩记录" title="每一局">
          {pr.sessions.length === 0 ? <p className="text-sm text-t3">还没有记录</p> : (
            <ol className="m-0 list-none p-0">
              {pr.sessions.map((x, i) => (
                <li key={x.id} className="grid items-center gap-8 border-b border-line py-5" style={{ gridTemplateColumns: "64px 1fr 160px 120px 140px" }}>
                  <span className="font-display text-[22px] text-t4" style={{ fontWeight: 700 }}>{roman(pr.sessions.length - i)}</span>
                  <span className="flex min-w-0 items-center gap-3">
                    <span className={clsx("font-serif text-base", x.status === "completed" ? "text-t1" : "text-t2")} style={{ fontWeight: 700 }}>
                      {x.status === "completed" ? `到达「${nodeTitle(x.ending_node)}」` : STATUS[x.status]}
                    </span>
                    {x.rewind && <span className="tag">回到分岔点重选</span>}
                  </span>
                  <span className="font-mono text-xs text-t3">经过 {x.nodes} 个场景</span>
                  <span className="font-mono text-xs text-t3">{x.duration_ms ? `用时 ${duration(x.duration_ms)}` : "—"}</span>
                  <span className="text-right font-mono text-xs text-t3">{timeAgo(x.started_at)}</span>
                </li>
              ))}
            </ol>
          )}
        </Section>
      </main>
    </div>
  );
}
