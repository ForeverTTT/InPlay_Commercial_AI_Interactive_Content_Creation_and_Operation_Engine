"use client";
// 全站任务中心：侧栏里的"生成中"指示，点开看每个故事的进度、已用时间，可以取消；任务结束时弹出提示（不管当前在哪个页面）。
// 生成在后台 worker 里进行（Redis 队列），关掉页面也不会停；这里每 4 秒查一次（没有任务时 30 秒）。
import { useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Check, Loader2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { friendly, jobs as jobsApi, meta } from "@/lib/api";
import type { MyJob } from "@/lib/types";

export const JOB_LABEL: Record<string, string> = {
  intent_characters: "角色和文字版故事", storyline: "故事线", visual: "画面", treatment: "文字版故事", fill_node: "续写一段",
  render_node: "重绘一张图", avatar: "重画头像", complete_character: "补全角色", report: "培训报告分析",
};
const DONE_TEXT: Record<string, string> = {
  intent_characters: "角色和文字版故事已就绪，去看看", storyline: "故事线已生成，可以试玩和确认了", visual: "画面全部完成，可以发布了",
  treatment: "文字版故事已重写", report: "培训报告的分析文字已生成",
};
const ACTIVE = ["queued", "running"];

export function elapsed(from: string | null | undefined, now = Date.now()): string {
  if (!from) return "";
  const s = Math.max(0, Math.round((now - new Date(from).getTime()) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

/** 当前是否在用真实模型（离线示例模式下生成的是固定样例内容） */
export function useMeta() {
  return useQuery({ queryKey: ["meta"], queryFn: meta.get, staleTime: 5 * 60_000 });
}

export function OfflineBadge({ className }: { className?: string }) {
  const m = useMeta();
  if (!m.data || m.data.real) return null;
  return (
    <span title="现在没有调用真实模型：生成的是固定的样例内容（.env 里 LLM_PROVIDER=fake，或用 pnpm dev --fake 启动）。改回 real 后用 pnpm dev 启动就是真实生成。"
      className={clsx("shrink-0 cursor-help whitespace-nowrap rounded-full bg-[var(--soft-warn)] px-2.5 py-0.5 text-[11px] font-medium text-warn", className)}>
      示例模式
    </span>
  );
}

export function TaskCenter({ compact = false, placement = "below" }: { compact?: boolean; placement?: "below" | "side" }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["my-jobs"], queryFn: jobsApi.mine,
    refetchInterval: (query) => ((query.state.data as MyJob[] | undefined)?.some((j) => ACTIVE.includes(j.status)) ? 4000 : 30000),
  });
  const list = q.data ?? [];
  const active = list.filter((j) => ACTIVE.includes(j.status));
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<{ job: MyJob; at: number } | null>(null);
  const seen = useRef<Map<string, string>>(new Map());
  const first = useRef(true);
  const now = useNow(active.length > 0);

  // 进行中 → 结束：弹出提示（第一次加载时已经结束的不提示）
  useEffect(() => {
    for (const j of list) {
      const before = seen.current.get(j.id);
      if (!first.current && before && ACTIVE.includes(before) && !ACTIVE.includes(j.status) && j.status !== "cancelled")
        setNotice({ job: j, at: Date.now() });
      seen.current.set(j.id, j.status);
    }
    if (q.data) first.current = false;
  }, [q.data]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 8000);
    return () => clearTimeout(t);
  }, [notice]);

  const cancel = async (j: MyJob) => {
    try { await jobsApi.cancel(j.id); } catch (e) { window.alert(friendly(e)); }
    void qc.invalidateQueries({ queryKey: ["my-jobs"] });
  };

  return (
    <div className="relative">
      {active.length > 0 && (
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} title={compact ? `生成中 · ${active.length}` : undefined}
          className={clsx("btn-glass h-10 gap-2.5 text-[13px] text-t2", compact ? "w-12 px-0" : "w-full px-3.5")}>
          <Loader2 size={14} strokeWidth={1.75} className="animate-spin text-teal" />
          {compact ? active.length : `生成中 · ${active.length}`}
        </button>
      )}
      {open && active.length > 0 && (
        <div className={clsx("glass absolute z-50 w-[360px] p-2 fade-in", placement === "side" ? "bottom-0 left-full ml-3" : "right-0 top-12")} role="dialog" aria-label="正在生成的任务">
          {active.map((j) => {
            const p = j.progress ?? {};
            return (
              <div key={j.id} className="flex flex-col gap-1.5 border-b border-line px-3 py-3 last:border-b-0">
                <div className="flex items-center justify-between gap-3">
                  <Link href={`/studio/${j.story_id}`} onClick={() => setOpen(false)} className="truncate text-[15px] font-semibold text-t1 hover:text-teal">
                    {j.story_title}
                  </Link>
                  <span className="shrink-0 font-mono text-[11px] text-t3">{elapsed(j.started_at ?? j.created_at, now)}</span>
                </div>
                <div className="flex items-center justify-between gap-3 text-xs text-t3">
                  <span className="truncate">{j.status === "queued" ? "排队中…" : `${JOB_LABEL[j.system] ?? j.system} · ${p.label ?? "生成中"}`}
                    {p.total ? <span className="num ml-1.5 text-t1">{p.done ?? 0}/{p.total}</span> : null}</span>
                  <button type="button" onClick={() => void cancel(j)} className="shrink-0 text-t3 hover:text-bad">取消</button>
                </div>
                {p.total ? <span className="h-1.5 overflow-hidden rounded-full bg-sunk"><span className="block h-full rounded-full bg-teal transition-[width]" style={{ width: `${Math.round(((p.done ?? 0) / p.total) * 100)}%` }} /></span> : null}
              </div>
            );
          })}
          <p className="m-0 px-3 py-2 text-[11px] text-t4">生成在后台进行，关掉页面也不会停。</p>
        </div>
      )}
      {notice && (
        <div className="fixed inset-x-0 top-5 z-[80] flex justify-center" role="status">
          <div className={clsx("glass flex items-center gap-3 !rounded-full px-5 py-3 text-sm rise", notice.job.status === "failed" ? "text-bad" : "text-t1")}>
            {notice.job.status === "failed" ? <X size={15} /> : <Check size={15} className="text-moss" />}
            <span>《{notice.job.story_title}》{notice.job.status === "failed"
              ? `${JOB_LABEL[notice.job.system] ?? ""}没有生成成功：${notice.job.error ?? ""}`.slice(0, 80)
              : DONE_TEXT[notice.job.system] ?? `${JOB_LABEL[notice.job.system] ?? "任务"}已完成`}</span>
            <Link href={`/studio/${notice.job.story_id}`} onClick={() => setNotice(null)} className="font-medium text-teal hover:text-t1">打开</Link>
            <button type="button" aria-label="关闭" onClick={() => setNotice(null)} className="text-t3 hover:text-t1"><X size={14} /></button>
          </div>
        </div>
      )}
    </div>
  );
}
