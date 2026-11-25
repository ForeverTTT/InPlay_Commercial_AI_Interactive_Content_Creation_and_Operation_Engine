"use client";
// 设定卡和设定抽屉（界面设计 6.2）：基调和画风在角色确认后锁定；标题和简介随时可改
import clsx from "clsx";
import { useState } from "react";
import { CornerMarks, Skeleton } from "@/components/ui/Decor";
import { CommitInput, Field } from "@/components/ui/Field";
import { Drawer } from "@/components/ui/Overlay";
import { friendly, stories } from "@/lib/api";
import { useStudio } from "@/lib/store/studio";
import { LIMITS } from "@inplay/story-schema";

export function BriefCard({ compact = false }: { compact?: boolean }) {
  const brief = useStudio((s) => s.brief);
  const sel = useStudio((s) => s.selection);
  const select = useStudio((s) => s.select);
  const progress = useStudio((s) => s.progress);
  if (!brief) {
    const label = Object.values(progress).at(-1)?.label ?? "正在理解你的想法";
    return (
      <div className="w-full max-w-[880px]">
        <Skeleton className="h-[68px]" />
        <p className="mt-3 text-center text-sm text-t2 fade-in">{label}</p>
      </div>
    );
  }
  const active = sel?.kind === "brief";
  return (
    <button onClick={() => select({ kind: "brief", id: "brief" })}
      className={clsx("group relative w-full max-w-[880px] rounded-[14px] border border-[var(--glass-line)] bg-[var(--glass-solid)] shadow-[0_10px_30px_var(--shadow)] px-6 text-left transition-colors duration-fast hover:bg-bg2 rise", compact ? "py-3" : "py-4")}>
      <CornerMarks show={active} />
      <span className="absolute inset-0 opacity-0 transition-opacity group-hover:opacity-100"><CornerMarks /></span>
      <div className="flex items-baseline gap-5">
        <span className="tag shrink-0">故事设定</span>
        <span className="shrink-0 font-serif text-lg text-t1">{brief.title}</span>
        <span className="min-w-0 truncate text-sm text-t2">{brief.logline}</span>
      </div>
      <div className="mt-1 flex gap-5 pl-[76px] text-xs text-t3">
        <span>基调：<span className="text-t2">{brief.tone}</span></span>
        <span className="min-w-0 truncate">画风：<span className="text-t2">{brief.art_style?.description}</span></span>
        {brief.art_style?.palette?.length ? (
          <span className="flex items-center gap-1">
            {brief.art_style.palette.slice(0, 5).map((c, i) => <span key={i} className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />)}
          </span>
        ) : null}
      </div>
    </button>
  );
}

export function BriefDrawer() {
  const s = useStudio();
  const open = s.selection?.kind === "brief";
  const brief = s.brief;
  const locked = !!s.detail?.characters_locked;
  const [hint, setHint] = useState<string | null>(null);
  if (!brief) return null;

  async function save(patch: Record<string, string>) {
    try {
      await stories.patch(s.storyId!, patch);
      await s.refresh();
      if (patch.art_style !== undefined) setHint("画风已修改，可以重绘头像");
    } catch (e) {
      s.say(friendly(e), "warn");
    }
  }

  return (
    <Drawer open={open} onClose={() => { s.select(null); setHint(null); }} title="故事设定">
      <div className="space-y-8">
        <Field label="标题" hint="和顶栏标题、发布弹窗里改的是同一份">
          <CommitInput value={brief.title} maxLength={LIMITS.TITLE_MAX} onCommit={(v) => v.trim() && save({ title: v.trim() })} className="font-serif text-lg" />
        </Field>
        <Field label="一句话简介">
          <CommitInput multiline value={brief.logline} maxLength={LIMITS.LOGLINE_MAX} onCommit={(v) => save({ logline: v.trim() })} />
        </Field>
        <Field label="基调" hint={locked ? "角色确认后基调已锁定" : undefined}>
          <CommitInput value={brief.tone} maxLength={30} disabled={locked} onCommit={(v) => v.trim() && save({ tone: v.trim() })} />
        </Field>
        <Field label="画风" hint={locked ? "角色确认后画风已锁定" : hint ?? "修改画风后不会自动重绘头像"}>
          <CommitInput multiline value={brief.art_style?.description ?? ""} maxLength={200} disabled={locked}
            onCommit={(v) => v.trim() && save({ art_style: v.trim() })} />
        </Field>
        <div className="grid grid-cols-2 gap-6 text-sm">
          <div><span className="tag mb-2 block">题材</span><span className="text-t2">{brief.genre}</span></div>
          <div><span className="tag mb-2 block">用途</span><span className="text-t2">{brief.purpose}</span></div>
          <div className="col-span-2"><span className="tag mb-2 block">背景</span><p className="leading-[1.7] text-t2">{[brief.setting?.time, brief.setting?.place].filter(Boolean).join(" · ")}{brief.setting?.world_rules?.length ? <span className="mt-1 block text-t3">{(brief.setting.world_rules as string[]).join("；")}</span> : null}</p></div>
          {!!brief.themes?.length && <div className="col-span-2"><span className="tag mb-2 block">主题</span><span className="text-t2">{brief.themes.join(" · ")}</span></div>}
        </div>
      </div>
    </Drawer>
  );
}
