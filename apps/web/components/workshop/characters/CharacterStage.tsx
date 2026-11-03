"use client";
// 第 Ⅰ 步：角色（界面设计 6.2）。像"选择队伍"界面：角色卡在画布中央横向排开
import clsx from "clsx";
import { motion } from "framer-motion";
import { Lock, Plus } from "lucide-react";
import { useState } from "react";
import { ArtPlaceholder, CornerMarks } from "@/components/ui/Decor";
import { useStudio } from "@/lib/store/studio";
import type { CharacterProfile } from "@/lib/types";
import { LIMITS } from "@inplay/story-schema";
import { personaLine } from "@/lib/persona";
import { withDefaults } from "@/lib/settings";
import { BriefCard } from "../brief/Brief";
import { WaitingStage } from "../WaitingStage";
import { StoryParamsPanel, TreatmentPanel } from "./StoryPrep";

export function useCharacterState() {
  const s = useStudio();
  const list = Object.values(s.characters).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const jobs = Object.values(s.activeJobs);
  const avatarBusy = (id: string) => jobs.some((j) => (j.system === "avatar" || j.system === "complete_character") && j.target_id === id);
  const failed = (c: CharacterProfile) =>
    !c.avatar_url && !avatarBusy(c.id!) && s.errors.some((e) => e.target === c.id) && !jobs.some((j) => j.system === "intent_characters");
  const generating = jobs.some((j) => j.system === "intent_characters");
  const allReady = list.length > 0 && list.every((c) => !!c.avatar_url);
  const canConfirm = !generating && allReady && list.length >= LIMITS.CHARACTERS_MIN && list.length <= LIMITS.CHARACTERS_MAX
    && !jobs.some((j) => j.system === "avatar" || j.system === "complete_character" || j.system === "treatment");
  return { list, avatarBusy, failed, generating, allReady, canConfirm };
}

export function CharacterCard({ c, index, locked, selected, failed, busy, onClick, palette }:
  { c: CharacterProfile; index: number; locked: boolean; selected: boolean; failed: boolean; busy: boolean; onClick: () => void; palette?: string[] }) {
  return (
    <motion.button layoutId={`char-${c.id}`} onClick={onClick} transition={{ duration: 0.48, ease: [0.2, 0.8, 0.2, 1] }}
      className="group relative w-[176px] text-left rise" style={{ animationDelay: `${index * 80}ms` }}>
      <div className={clsx("relative aspect-[3/4] overflow-hidden border transition-colors duration-fast", failed ? "border-ember" : "border-line group-hover:border-t3")}>
        {c.avatar_url && !busy
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={c.avatar_url} alt={c.name} className="h-full w-full object-cover fade-in" />
          : <ArtPlaceholder palette={palette} seed={c.name} className="h-full w-full" shimmer={!failed} />}
        {locked && (
          <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center glass-flat text-goldtext fade-in">
            <Lock size={12} strokeWidth={1.5} />
          </span>
        )}
        {failed && <span className="absolute inset-x-0 bottom-0 bg-[rgba(var(--scrim-rgb),0.85)] px-3 py-1.5 text-xs text-bad">头像没能画成，点开再试一次</span>}
        {!failed && (!c.avatar_url || busy) && <Status text="画像显影中" />}
      </div>
      <CornerMarks show={selected} inset={-5} size={12} />
      <span className="absolute inset-0 opacity-0 transition-opacity duration-fast group-hover:opacity-100"><CornerMarks inset={-5} size={12} /></span>
      <h3 className="mt-4 font-serif text-lg text-t1">{c.name}</h3>
      <p className="tag mt-1">{personaLine(c.appearance, c.role)}</p>
      <p className="mt-2 line-clamp-2 text-sm leading-[1.6] text-t2">{c.bio || "　"}</p>
    </motion.button>
  );
}

/** 角色卡上的生成状态（设计稿 C）：跳动的小点 + 一句话 */
function Status({ text, quiet }: { text: string; quiet?: boolean }) {
  return (
    <span className={clsx("absolute inset-0 flex items-center justify-center gap-2 font-mono text-xs", quiet ? "text-t3" : "text-goldtext")}
      style={{ letterSpacing: "0.12em" }}>
      {!quiet && <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-gold" />}{text}
    </span>
  );
}

export function CharacterStage({ onConfirm }: { onConfirm: () => void }) {
  const s = useStudio();
  const { list, avatarBusy, failed, generating, canConfirm } = useCharacterState();
  const locked = !!s.detail?.characters_locked;
  // 角色位占位：已经开始写角色时是"设定撰写中"，还在读想法时是"待登场"
  const writing = Object.values(s.steps).some((st) => st.characters);
  const palette = s.brief?.art_style?.palette;
  const [hover, setHover] = useState(false);
  const minChars = withDefaults(s.detail?.settings).characters[0];
  return (
    <div className="absolute inset-0 overflow-y-auto contour">
      <div className="absolute inset-0 vignette pointer-events-none" />
      <div className="relative flex min-h-full flex-col items-center px-10 pb-24 pt-14">
        <BriefCard />
        {/* 生成中：横向状态条放在角色卡上方（不和下面的文字版故事 / 参数两栏混排） */}
        {generating && <div className="mt-10 flex w-full justify-center"><WaitingStage strip /></div>}
        <div className={clsx("flex flex-wrap items-start justify-center gap-8", generating ? "mt-10" : "mt-16")}>
          {list.map((c, i) => (
            <CharacterCard key={c.id} c={c} index={i} locked={locked} palette={palette}
              selected={s.selection?.kind === "character" && s.selection.id === c.id}
              failed={failed(c)} busy={avatarBusy(c.id!)} onClick={() => s.select({ kind: "character", id: c.id! })} />
          ))}
          {generating && list.length < minChars && Array.from({ length: minChars - list.length }).map((_, i) => (
            <div key={`ph${i}`} className="w-[176px]">
              <div className="relative aspect-[3/4] border border-dashed border-line2">
                <Status text={writing ? "设定撰写中" : "待登场"} quiet={!writing} />
              </div>
              <div className="mt-4 h-5 w-20 shimmer" />
              <div className="mt-2 h-3 w-28 shimmer" />
            </div>
          ))}
          {!locked && !generating && list.length < LIMITS.CHARACTERS_MAX && s.brief && (
            <button onClick={() => s.select({ kind: "new-character", id: "new" })}
              className="group flex aspect-[3/4] w-[176px] flex-col items-center justify-center gap-3 border border-dashed border-line text-t3 transition-colors duration-fast hover:border-gold hover:text-goldtext rise">
              <Plus size={22} strokeWidth={1.5} />
              <span className="font-serif text-base">新角色</span>
            </button>
          )}
        </div>
        {s.brief && (
          <div className="mt-16 grid w-full max-w-[1180px] items-start gap-6" style={{ gridTemplateColumns: "minmax(0, 1.6fr) minmax(340px, 1fr)" }}>
            <TreatmentPanel />
            <StoryParamsPanel />
          </div>
        )}
        <div className="mt-12 flex flex-col items-center gap-3">
          {!locked && (
            <div onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} className="flex flex-col items-center gap-3">
              <button disabled={!canConfirm} onClick={onConfirm}
                className="btn-gold h-[52px] px-10 text-base">
                确认角色和故事，生成故事线
              </button>
              <p className={clsx("h-5 text-xs text-t3 transition-opacity", hover && !canConfirm ? "opacity-100" : "opacity-0")}>
                {list.length < LIMITS.CHARACTERS_MIN ? `至少需要 ${LIMITS.CHARACTERS_MIN} 个角色` : "等所有头像都画好后才能确认"}
              </p>
            </div>
          )}
          {locked && <p className="text-sm text-t2">角色已确认</p>}
        </div>
      </div>
    </div>
  );
}

/** 角色确认后：整排卡片缩小，移到画布左上角，变成一排小头像（共享 layoutId） */
export function CharacterStrip() {
  const s = useStudio();
  const list = Object.values(s.characters).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  return (
    <div className="absolute left-6 top-5 z-10 flex items-center gap-2">
      {list.map((c) => (
        <motion.button key={c.id} layoutId={`char-${c.id}`} transition={{ duration: 0.48, ease: [0.2, 0.8, 0.2, 1] }}
          onClick={() => s.select({ kind: "character", id: c.id! })} title={`${c.name} · ${c.role}`}
          className="relative h-10 w-[30px] overflow-hidden border border-line transition-colors hover:border-gold">
          {c.avatar_url
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={c.avatar_url} alt={c.name} className="h-full w-full object-cover" />
            : <ArtPlaceholder seed={c.name} className="h-full w-full" shimmer={false} />}
        </motion.button>
      ))}
      <span className="ml-2 flex items-center gap-1 text-xs text-t3"><Lock size={11} strokeWidth={1.5} />角色已锁定</span>
    </div>
  );
}
