"use client";
// 角色抽屉：编辑名字、身份、性格、动机、说话风格、外貌、简介；"续写简介"和"重绘头像"
import { useState } from "react";
import { ArtPlaceholder } from "@/components/ui/Decor";
import { Button } from "@/components/ui/Button";
import { CommitInput, Field, Input } from "@/components/ui/Field";
import { ConfirmDialog, Drawer } from "@/components/ui/Overlay";
import { characters as charApi, friendly } from "@/lib/api";
import { useStudio } from "@/lib/store/studio";
import type { CharacterProfile } from "@/lib/types";
import { LIMITS } from "@inplay/story-schema";
import { remember } from "../ApiChoice";
import { useJobEta } from "../WaitingStage";

const FN: Record<string, string> = { protagonist: "主角", ally: "同伴", antagonist: "对手", mentor: "引路人", foil: "映衬", other: "其他" };

function NewCharacter({ onDone }: { onDone: () => void }) {
  const s = useStudio();
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [appearance, setAppearance] = useState("");
  const [busy, setBusy] = useState(false);
  async function create() {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const c = await charApi.create(s.storyId!, { name: name.trim(), role: role.trim(), appearance: appearance.trim() } as any);
      s.upsertCharacter(c);
      // 新角色：先续写空着的字段，写完再画头像（确认角色前头像必须就绪）
      s.watchJob(await charApi.complete(c.id!), () => {
        charApi.avatar(c.id!).then((j) => useStudio.getState().watchJob(j)).catch((e) => s.say(friendly(e), "warn"));
      });
      s.select({ kind: "character", id: c.id! });
      onDone();
    } catch (e) {
      s.say(friendly(e), "warn");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-8">
      <Field label="名字"><Input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} autoFocus className="font-serif text-lg" /></Field>
      <Field label="身份" hint="例如：室友、房东、导游"><Input value={role} maxLength={20} onChange={(e) => setRole(e.target.value)} /></Field>
      <Field label="外貌（可空）" hint="空着的字段会由叙述者续写"><Input value={appearance} maxLength={300} onChange={(e) => setAppearance(e.target.value)} /></Field>
      <Button variant="primary" busy={busy} disabled={!name.trim()} onClick={create}>加入故事</Button>
    </div>
  );
}

export function CharacterDrawer() {
  const s = useStudio();
  const sel = s.selection;
  const open = sel?.kind === "character" || sel?.kind === "new-character";
  const c: CharacterProfile | undefined = sel?.kind === "character" ? s.characters[sel.id] : undefined;
  const locked = !!s.detail?.characters_locked;
  const [hint, setHint] = useState<string | null>(null);
  const [del, setDel] = useState(false);
  const jobs = Object.values(s.activeJobs);
  const busy = !!c && jobs.some((j) => (j.system === "avatar" || j.system === "complete_character") && j.target_id === c.id);
  const eta = useJobEta(["avatar", "complete_character"], c?.id);
  const generating = jobs.some((j) => j.system === "intent_characters");
  const err = c ? s.errors.filter((e) => e.target === c.id).at(-1) : undefined;
  // 角色生成任务进行中：头像已经画好的角色可以先改，还在画头像的角色等画完再改
  const readOnly = locked || (generating && !c?.avatar_url);

  async function save(patch: Partial<CharacterProfile>) {
    if (!c) return;
    try {
      const r = await charApi.patch(c.id!, patch);
      s.upsertCharacter({ ...r, avatar_url: r.avatar_url ?? c.avatar_url });
      if (patch.appearance !== undefined) setHint("外貌已修改，可以重绘头像");
    } catch (e) {
      s.say(friendly(e), "warn");
    }
  }
  async function job(fn: () => Promise<any>) {
    try {
      s.watchJob(await fn());
    } catch (e) {
      s.say(friendly(e), "warn");
    }
  }
  async function remove() {
    if (!c) return;
    try {
      await charApi.remove(c.id!);
      s.removeCharacter(c.id!);
    } catch (e) {
      s.say(friendly(e), "warn");
    }
    setDel(false);
  }

  const close = () => { s.select(null); setHint(null); };
  const count = Object.keys(s.characters).length;

  return (
    <>
      <Drawer open={open} onClose={close} title={sel?.kind === "new-character" ? "新角色" : c?.name ?? "角色"}
        footer={c && !readOnly ? (
          <>
            <Button size="sm" variant="primary" busy={busy} onClick={() => job(async () => { await remember(s.storyId!, s.detail?.settings, "characters"); return charApi.complete(c.id!); })}>续写简介</Button>
            <Button size="sm" busy={busy} onClick={() => job(async () => { await remember(s.storyId!, s.detail?.settings, "visual"); return charApi.avatar(c.id!); })}>{c.avatar_url ? "重绘头像" : "画头像"}</Button>
            <Button size="sm" variant="danger" className="ml-auto" disabled={count <= LIMITS.CHARACTERS_MIN} onClick={() => setDel(true)}>删除角色</Button>
          </>
        ) : undefined}>
        {sel?.kind === "new-character" && <NewCharacter onDone={() => undefined} />}
        {c && (
          <div className="space-y-8">
            <div className="flex gap-5">
              <div className={`relative w-[120px] shrink-0 aspect-[3/4] overflow-hidden border ${err && !c.avatar_url ? "border-ember" : "border-line"}`}>
                {c.avatar_url && !busy
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={c.avatar_url} alt={c.name} className="h-full w-full object-cover fade-in" />
                  : <ArtPlaceholder palette={s.brief?.art_style?.palette} seed={c.name} className="h-full w-full" shimmer={busy || generating} />}
              </div>
              <div className="min-w-0 flex-1 space-y-2 pt-1 text-sm">
                {c.narrative_function && <p className="tag">{FN[c.narrative_function] ?? c.narrative_function}</p>}
                {busy && <p className="text-t2">{c.avatar_url ? "画像正在显影" : "正在补全设定，接着画头像"}{eta && <span className="text-t3"> · {eta}</span>}</p>}
                {err && !busy && <p className="text-ember">{err.message || "这一段没能写成，再试一次"}</p>}
                {hint && !busy && <p className="text-goldtext">{hint}</p>}
                {locked && <p className="text-t3">角色已确认，只能查看</p>}
                {generating && !locked && !c?.avatar_url && <p className="text-t3">头像还在画，画好后就可以修改</p>}
              </div>
            </div>
            <Field label="名字"><CommitInput value={c.name} maxLength={20} disabled={readOnly} onCommit={(v) => v.trim() && save({ name: v.trim() })} className="font-serif text-lg" /></Field>
            <Field label="身份"><CommitInput value={c.role} maxLength={20} disabled={readOnly} onCommit={(v) => save({ role: v.trim() })} /></Field>
            <Field label="性格" hint="用顿号或逗号分隔，最多 6 个">
              <CommitInput value={(c.personality ?? []).join("、")} disabled={readOnly}
                onCommit={(v) => save({ personality: v.split(/[、,，\s]+/).map((x) => x.trim()).filter(Boolean).slice(0, 6) })} />
            </Field>
            <Field label="动机"><CommitInput multiline value={c.motivation ?? ""} maxLength={200} disabled={readOnly} onCommit={(v) => save({ motivation: v })} /></Field>
            <Field label="说话风格"><CommitInput value={c.speech_style ?? ""} maxLength={100} disabled={readOnly} onCommit={(v) => save({ speech_style: v })} /></Field>
            <Field label="外貌"><CommitInput multiline value={c.appearance ?? ""} maxLength={300} disabled={readOnly} onCommit={(v) => save({ appearance: v })} /></Field>
            <Field label="简介"><CommitInput multiline value={c.bio ?? ""} maxLength={300} disabled={readOnly} onCommit={(v) => save({ bio: v })} /></Field>
            {c.secret && <Field label="秘密"><CommitInput multiline value={c.secret} maxLength={200} disabled={readOnly} onCommit={(v) => save({ secret: v })} /></Field>}
          </div>
        )}
      </Drawer>
      <ConfirmDialog open={del} onClose={() => setDel(false)} title={`删除「${c?.name ?? ""}」？`} message="这个角色会从故事里移除，不能恢复。"
        confirmText="删除" danger onConfirm={remove} />
    </>
  );
}
