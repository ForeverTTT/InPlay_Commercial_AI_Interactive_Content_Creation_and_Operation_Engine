"use client";
// 制作故事时选择引入哪些知识库、哪些知识点（ToB 方案第 1 节：由作者自己选，不自动引入）。
// 首页高级设置和角色页共用。point_ids 为空 = 这个知识库的全部知识点。
import clsx from "clsx";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, Check, ChevronDown } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { kb } from "@/lib/api";
import type { KbOutline, StoryKnowledgeItem } from "@/lib/types";

export function KnowledgePicker({ value, onChange, disabled, compact }:
  { value: StoryKnowledgeItem[]; onChange: (v: StoryKnowledgeItem[]) => void; disabled?: boolean; compact?: boolean }) {
  const list = useQuery({ queryKey: ["kb"], queryFn: kb.list, staleTime: 10_000 });
  const ready = (list.data ?? []).filter((k) => k.status === "ready" && k.points > 0);
  const [open, setOpen] = useState<string | null>(null);
  const selected = new Map(value.map((v) => [v.kb_id, v]));

  const toggle = (id: string) => {
    if (disabled) return;
    if (selected.has(id)) onChange(value.filter((v) => v.kb_id !== id));
    else onChange([...value, { kb_id: id, point_ids: [] }]);
  };

  if (list.isLoading) return <p className="m-0 text-xs text-t3">正在读取知识库…</p>;
  if (!ready.length)
    return (
      <p className="m-0 text-xs leading-relaxed text-t3">
        还没有可用的知识库。<Link href="/knowledge" className="text-goldtext hover:text-goldhi">去上传企业制度</Link>，
        处理完成后就可以在这里选择，让故事里的规定、判定和出局原因都有原文出处。
      </p>
    );
  return (
    <div className="flex flex-col gap-2">
      {ready.map((k) => {
        const on = selected.get(k.id);
        return (
          <div key={k.id} className={clsx("border transition-colors", on ? "border-gold" : "border-line")}>
            <div className="flex items-center gap-3 px-3 py-2">
              <button type="button" onClick={() => toggle(k.id)} disabled={disabled} aria-pressed={!!on}
                className={clsx("flex h-4 w-4 shrink-0 items-center justify-center border", on ? "border-gold bg-gold text-bg0" : "border-line-2")}>
                {on && <Check size={11} strokeWidth={3} />}
              </button>
              <button type="button" onClick={() => toggle(k.id)} disabled={disabled} className="flex min-w-0 flex-1 items-baseline gap-2 text-left">
                <BookOpen size={13} strokeWidth={1.5} className="shrink-0 self-center text-goldtext" />
                <span className="truncate text-[13px] text-t1">{k.name}</span>
                {k.sample && <span className="shrink-0 text-[11px] text-goldtext">样例</span>}
                {k.domain && !compact && <span className="shrink-0 text-[11px] text-t3">{k.domain}</span>}
              </button>
              <span className="shrink-0 font-mono text-[10px] text-t3">
                {on ? (on.point_ids.length ? `${on.point_ids.length} / ${k.points}` : `全部 ${k.points}`) : k.points}{compact ? "" : " 个知识点"}
              </span>
              {on && (
                <button type="button" onClick={() => setOpen(open === k.id ? null : k.id)} className="shrink-0 text-t3 hover:text-t1" aria-label="选择知识点">
                  <ChevronDown size={14} className={clsx("transition-transform", open === k.id && "rotate-180")} />
                </button>
              )}
            </div>
            {on && open === k.id && (
              <PointList kbId={k.id} item={on} disabled={disabled}
                onChange={(ids) => onChange(value.map((v) => (v.kb_id === k.id ? { ...v, point_ids: ids } : v)))} />
            )}
          </div>
        );
      })}
      {!compact && <Link href="/knowledge" className="self-start text-[11px] text-t3 hover:text-goldtext">管理知识库 →</Link>}
    </div>
  );
}

function PointList({ kbId, item, onChange, disabled }: { kbId: string; item: StoryKnowledgeItem; onChange: (ids: string[]) => void; disabled?: boolean }) {
  const q = useQuery<KbOutline>({ queryKey: ["kb", kbId, "outline"], queryFn: () => kb.outline(kbId) });
  if (!q.data) return <p className="m-0 border-t border-line px-3 py-2 text-xs text-t3">正在读取知识点…</p>;
  const all = q.data.categories.flatMap((c) => c.points.map((p) => p.id));
  const chosen = new Set(item.point_ids.length ? item.point_ids : all);
  const set = (ids: Set<string>) => onChange(ids.size === all.length ? [] : all.filter((id) => ids.has(id)));
  const flip = (id: string) => {
    const next = new Set(chosen);
    if (next.has(id)) next.delete(id); else next.add(id);
    if (next.size) set(next);
  };
  return (
    <div className="max-h-[260px] overflow-y-auto border-t border-line px-3 py-2">
      {q.data.categories.map((c) => {
        const ids = c.points.map((p) => p.id);
        const allOn = ids.every((id) => chosen.has(id));
        return (
          <div key={c.id ?? c.name} className="mb-2">
            <button type="button" disabled={disabled} onClick={() => {
              const next = new Set(chosen);
              ids.forEach((id) => (allOn ? next.delete(id) : next.add(id)));
              if (next.size) set(next);
            }} className="text-[11px] text-goldtext hover:text-goldhi">{c.name} {allOn ? "（全选）" : ""}</button>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {c.points.map((p) => (
                <button key={p.id} type="button" disabled={disabled} onClick={() => flip(p.id)} title={p.summary}
                  className={clsx("border px-2 py-0.5 text-[11px] transition-colors",
                    chosen.has(p.id) ? "border-gold text-t1" : "border-line text-t3 hover:text-t2")}>
                  {p.title}{p.must_rule ? " ·规" : ""}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
