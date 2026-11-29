"use client";
// 第 Ⅰ 步下半部分：文字版故事（AI 写，作者可以改、可以重写）和故事线参数（幕数、场景数、结局数……）。
// 确认角色后故事线会按这两样来生成。
import clsx from "clsx";
import { PenLine, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { LoadingRing } from "@/components/ui/Decor";
import { ConfirmDialog } from "@/components/ui/Overlay";
import { EstimateLine, StoryFields } from "@/components/ui/SettingsFields";
import { friendly, kb, stories } from "@/lib/api";
import type { StoryKnowledgeItem } from "@/lib/types";
import { KnowledgePicker } from "@/components/knowledge/KnowledgePicker";
import { withDefaults, type Settings } from "@/lib/settings";
import { useStudio } from "@/lib/store/studio";
import { remember } from "../ApiChoice";
import { useJobEta } from "../WaitingStage";

export function TreatmentPanel() {
  const s = useStudio();
  const t = s.detail?.treatment ?? null;
  const jobs = Object.values(s.activeJobs);
  const writingChars = jobs.some((j) => j.system === "intent_characters");
  const rewriting = jobs.some((j) => j.system === "treatment");
  const eta = useJobEta(["treatment"]);
  const storylineStarted = !!s.detail && ["storyline", "storyline_confirmed", "rendered", "published"].includes(s.detail.stage);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el) { el.style.height = "auto"; el.style.height = `${el.scrollHeight + 2}px`; }
  }, [draft, editing]);

  const save = async () => {
    if (draft.trim().length < 20) return s.say("文字版故事至少写 20 个字", "warn");
    setBusy(true);
    try {
      const d = await stories.putTreatment(s.storyId!, draft.trim());
      useStudio.setState({ detail: d });
      setEditing(false);
      s.say(storylineStarted ? "已保存，重新生成故事线时会按这个版本" : "已保存，故事线会按这个版本来写");
    } catch (e) { s.say(friendly(e), "warn"); } finally { setBusy(false); }
  };
  const regenerate = async () => {
    setAsk(false);
    try {
      await remember(s.storyId!, s.detail?.settings, "treatment");
      const r = await stories.regenerateTreatment(s.storyId!);
      s.watchJob(r.job);
    } catch (e) { s.say(friendly(e), "warn"); }
  };

  const waiting = (writingChars && !t) || rewriting;
  return (
    <section aria-labelledby="treatment-title" className="glass-flat flex min-w-0 flex-col gap-4 px-8 py-7">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <span className="kicker">THE STORY · 文字版故事</span>
          <h2 id="treatment-title" className="m-0 font-serif text-xl text-t1" style={{ fontWeight: 600 }}>故事会这样展开</h2>
        </div>
        {t && !editing && !waiting && (
          <div className="flex shrink-0 gap-2">
            <Button size="sm" onClick={() => { setDraft(t.text); setEditing(true); }}><PenLine size={13} strokeWidth={1.5} className="mr-1.5" />修改</Button>
            <Button size="sm" onClick={() => (t.source === "user" ? setAsk(true) : void regenerate())}>
              <RefreshCw size={13} strokeWidth={1.5} className="mr-1.5" />重新生成
            </Button>
          </div>
        )}
      </div>
      {waiting && (
        <div className="flex items-center gap-3 py-8 text-sm text-t3"><LoadingRing size={22} />
          {rewriting ? `正在按现在的角色重写${eta ? ` · ${eta}` : "…"}` : "角色写好后，AI 会接着写出完整的故事（和头像同时进行）"}
        </div>
      )}
      {!waiting && !t && (
        <div className="flex items-center justify-between gap-4 py-4 text-sm text-t3">
          还没有文字版故事
          {s.detail && s.detail.stage !== "idea" && <Button size="sm" onClick={() => void regenerate()}>生成文字版故事</Button>}
        </div>
      )}
      {!waiting && t && !editing && (
        <>
          <div className="max-h-[360px] overflow-y-auto pr-2">
            {t.text.split(/\n\s*\n/).map((para, i) => (
              <p key={i} className="m-0 mb-3 font-serif text-[15px] leading-[1.95] text-t2">{para}</p>
            ))}
          </div>
          <p className="m-0 font-mono text-[11px] text-t4">
            {t.source === "user" ? "你修改过的版本" : "AI 写的版本"} · {Array.from(t.text).length} 字 ·
            {storylineStarted ? " 修改后，重新生成故事线时生效" : " 确认角色后，故事线会按它来写"}
          </p>
        </>
      )}
      {editing && (
        <>
          <textarea ref={ref} value={draft} maxLength={3000} onChange={(e) => setDraft(e.target.value)} aria-label="文字版故事"
            className="min-h-[240px] w-full resize-none rounded-2xl border border-line bg-field p-4 text-[15px] leading-[1.9] text-t1 outline-none focus:border-gold" />
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] text-t4">{Array.from(draft).length} / 3000 · 段落之间空一行</span>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => setEditing(false)}>取消</Button>
              <Button size="sm" variant="solid" busy={busy} onClick={() => void save()}>保存</Button>
            </div>
          </div>
        </>
      )}
      <ConfirmDialog open={ask} onClose={() => setAsk(false)} title="重新生成文字版故事" confirmText="重新生成" onConfirm={() => void regenerate()}
        message="你修改过这篇故事，重新生成会覆盖你的修改。" />
    </section>
  );
}

/** 故事线参数：改了就保存（从下一次生成故事线开始生效） */
export function StoryParamsPanel() {
  const s = useStudio();
  const [value, setValue] = useState<Settings>(() => withDefaults(s.detail?.settings));
  const [saved, setSaved] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const storylineStarted = !!s.detail && ["storyline", "storyline_confirmed", "rendered", "published"].includes(s.detail.stage);

  useEffect(() => { setValue(withDefaults(s.detail?.settings)); }, [s.detail?.story.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const change = (v: Settings) => {
    setValue(v);
    setSaved(false);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        const d = await stories.putSettings(s.storyId!, { ...v, providers: useStudio.getState().detail?.settings?.providers ?? {} });
        useStudio.setState({ detail: d });
        setSaved(true);
      } catch (e) { s.say(friendly(e), "warn"); }
    }, 500);
  };

  return (
    <section aria-labelledby="params-title" className="glass-flat flex flex-col gap-3 px-8 py-7">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <span className="kicker">THE SCALE · 故事线参数</span>
          <h2 id="params-title" className="m-0 font-serif text-xl text-t1" style={{ fontWeight: 600 }}>故事有多大</h2>
        </div>
        <span className={clsx("font-mono text-[10px]", saved ? "text-t4" : "text-goldtext")}>
          {saved ? "SAVED" : "SAVING…"}
        </span>
      </div>
      <div className="flex flex-col">
        <StoryFields value={value} onChange={change} />
      </div>
      <EstimateLine value={value} />
      <p className="m-0 text-[11px] text-t4">{storylineStarted ? "改了之后，重新生成故事线时生效" : "确认角色后按这些参数生成故事线；默认值就是平时的规模"}</p>
      <StoryKnowledgePanel />
    </section>
  );
}

/** 引入的知识库（ToB）：故事线确认之前都可以改，下一次生成故事线时生效 */
function StoryKnowledgePanel() {
  const s = useStudio();
  const [items, setItems] = useState<StoryKnowledgeItem[] | null>(null);
  const locked = !!s.detail && ["storyline_confirmed", "rendered", "published"].includes(s.detail.stage);
  useEffect(() => {
    if (!s.storyId) return;
    kb.story(s.storyId).then((r) => setItems(r.items)).catch(() => setItems([]));
  }, [s.storyId]);
  const change = async (v: StoryKnowledgeItem[]) => {
    setItems(v);
    try {
      const r = await kb.putStory(s.storyId!, v);
      setItems(r.items);
    } catch (e) { s.say(friendly(e), "warn"); }
  };
  if (items === null) return null;
  return (
    <div className="mt-3 border-t border-line pt-4">
      <span className="kicker mb-2 block">KNOWLEDGE · 引入知识库</span>
      <KnowledgePicker value={items} onChange={(v) => void change(v)} disabled={locked} compact />
      <p className="m-0 mt-2 text-[11px] text-t4">
        {locked ? "故事线已经确认，知识库不能再更换" : items.length ? "故事线会考查选中的知识点：选项判定、填写题和出局原因都会标出原文出处" : "不引入知识库就是普通故事"}
      </p>
    </div>
  );
}
