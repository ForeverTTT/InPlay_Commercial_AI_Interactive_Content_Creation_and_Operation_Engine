"use client";
// 创作台的输入面板（界面设计 v4）：AI 模块，粉蓝渐变细边 + 3D 流体图标；圆角输入框；示例开场（ExamplePicker，
// 点击后带入推荐的用途和画风）；Ctrl + Enter 开始创作
// "高级设置"可以在开始前调角色数、时长、用途、画风和故事规模（默认值就是平时的规模；之后在角色页还能再改故事规模）
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { friendly, stories } from "@/lib/api";
import { useIdentity } from "@/lib/identity/IdentityProvider";
import { DEFAULT_SETTINGS, type Settings } from "@/lib/settings";
import { CastFields, EstimateLine, StoryFields } from "../ui/SettingsFields";
import { ExamplePicker } from "./ExamplePicker";
import { LIMITS } from "@inplay/story-schema";
import type { StoryKnowledgeItem } from "@/lib/types";
import { KnowledgePicker } from "../knowledge/KnowledgePicker";
import { API_CHOICES, rememberLocal, savedChoice, type ApiChoice } from "../workshop/ApiChoice";

const PLACEHOLDER = "一个新入职的银行柜员，第一次独自接待一位情绪激动、坚持要大额转账的老人……";

export const IDEA_KEY = "inplay.transition.idea";
const PENDING_KEY = "inplay.pending_idea";
const SETTINGS_KEY = "inplay.create_settings";

export function IdeaInput() {
  const router = useRouter();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [lifting, setLifting] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  // 引入的知识库（ToB）：作者自己选，不自动引入；不记在本机，每个故事单独选
  const [knowledge, setKnowledge] = useState<StoryKnowledgeItem[]>([]);
  const [provider, setProvider] = useState<ApiChoice>("openai");
  const { user } = useIdentity();
  const changed = JSON.stringify(settings) !== JSON.stringify(DEFAULT_SETTINGS);

  // 高级设置记在本机：下次创作沿用
  useEffect(() => { setProvider(savedChoice("characters")); }, []);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) setSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(raw) });
    } catch { /* 忽略 */ }
  }, []);
  const updateSettings = (v: Settings) => {
    setSettings(v);
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(v)); } catch { /* 忽略 */ }
  };

  // 没登录时写下的想法：登录 / 注册回来后自动填回去
  useEffect(() => {
    try {
      const pending = sessionStorage.getItem(PENDING_KEY);
      if (pending) {
        setValue(pending);
        sessionStorage.removeItem(PENDING_KEY);
        setTimeout(() => ref.current?.focus(), 100);
      }
    } catch { /* 忽略 */ }
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    const lh = 27;
    el.style.height = `${Math.max(lh * 3, Math.min(el.scrollHeight, lh * 5 + 8))}px`;
  }, [value]);

  const len = value.trim().length;
  const ok = len >= LIMITS.IDEA_MIN && len <= LIMITS.IDEA_MAX;

  async function submit() {
    if (busy) return;
    if (!ok) {
      setErr(len < LIMITS.IDEA_MIN ? `再多写几个字吧（至少 ${LIMITS.IDEA_MIN} 个字）` : `开场最多 ${LIMITS.IDEA_MAX} 个字`);
      return;
    }
    if (!user) {
      // 创作需要登录：先记下这句开场，登录后回到创作台继续
      try { sessionStorage.setItem(PENDING_KEY, value.trim()); } catch { /* 忽略 */ }
      router.push(`/login?next=${encodeURIComponent("/#create")}`);
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      (["characters", "storyline", "visual", "treatment"] as const).forEach((k) => rememberLocal(k, provider));
      const r = await stories.create(value.trim(), {
        ...settings,
        providers: { characters: provider, storyline: provider, visual: provider, treatment: provider },
      }, knowledge);
      try { sessionStorage.setItem(IDEA_KEY, value.trim()); } catch { /* 忽略 */ }
      setLifting(true); // 这句话"浮起"，然后过渡到故事工坊
      setTimeout(() => router.push(`/studio/${r.story.id}?step=characters`), 420);
    } catch (e) {
      setErr(friendly(e));
      setBusy(false);
    }
  }

  return (
    <div className="ai-ring">
    <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="ai-in relative m-0 flex flex-col gap-4 px-[26px] pb-6 pt-6">
      <div className="flex items-center justify-between">
        <label htmlFor="idea" className="flex items-center gap-3">
          <span aria-hidden className="fluid h-11 w-11" />
          <span className="flex flex-col gap-0.5"><b className="text-[15px] font-semibold text-t1">你的开场</b><span className="text-xs text-t3">OPENING LINE</span></span>
        </label>
        <span className="num text-xs text-t3">{len} / {LIMITS.IDEA_MAX}</span>
      </div>
      <motion.div animate={lifting ? { y: -160, opacity: 0 } : { y: 0, opacity: 1 }} transition={{ duration: 0.42, ease: [0.2, 0.8, 0.2, 1] }}
        className="flex items-start rounded-2xl border border-line bg-sunk px-4 py-3.5">
        <textarea
          id="idea"
          ref={ref}
          value={value}
          rows={3}
          maxLength={LIMITS.IDEA_MAX + 20}
          disabled={busy}
          placeholder={PLACEHOLDER}
          onChange={(e) => { setValue(e.target.value); setErr(null); }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void submit();
            }
          }}
          className="min-w-0 flex-1 resize-none bg-transparent text-base leading-[1.7] text-t1 outline-none placeholder:text-t4"
        />
      </motion.div>
      <ExamplePicker onPick={(x) => {
        setValue(x.idea);
        setErr(null);
        // 只带入用途和画风；角色数、幕数等你调过的设置不动
        updateSettings({ ...settings, purpose: x.purpose, art_style: x.art_style });
        ref.current?.focus();
      }} />
      <div className="border-t border-line pt-3.5">
        <button type="button" onClick={() => setAdvanced((v) => !v)} aria-expanded={advanced}
          className="flex w-full items-center justify-between text-sm font-medium text-t1 transition-colors hover:text-t2">
          <span className="flex items-center gap-2">
            <SlidersHorizontal size={14} strokeWidth={1.5} />高级设置
            {changed && <span className="rounded-full bg-[var(--soft-blue)] px-2 py-0.5 text-[11px] font-normal text-teal">已调整</span>}
            {knowledge.length > 0 && <span className="rounded-full bg-[var(--soft-blue)] px-2 py-0.5 text-[11px] font-normal text-teal">知识库 {knowledge.length}</span>}
          </span>
          <span className="flex items-center gap-2 text-xs text-t3">
            {!advanced && "角色数、时长、画风、故事规模、知识库"}
            <ChevronDown size={15} strokeWidth={1.5} className={clsx("transition-transform", advanced && "rotate-180")} />
          </span>
        </button>
        <AnimatePresence initial={false}>
          {advanced && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.24 }} className="overflow-hidden">
              <div className="mt-3 flex flex-col gap-3">
                <div className="sunk px-3.5 py-2.5">
                  <span className="kicker mb-1 block">CAST · 角色与风格</span>
                  <CastFields value={settings} onChange={updateSettings} />
                </div>
                <div className="sunk px-3.5 py-2.5">
                  <span className="kicker mb-1 block">SCALE · 故事规模</span>
                  <StoryFields value={settings} onChange={updateSettings} />
                </div>
                {user && (
                  <div className="sunk px-3.5 py-3">
                    <span className="kicker mb-2 block">KNOWLEDGE · 引入知识库（企业培训）</span>
                    <KnowledgePicker value={knowledge} onChange={setKnowledge} disabled={busy} />
                  </div>
                )}
              </div>
              <div className="mt-3 flex items-center justify-between">
                <EstimateLine value={settings} />
                {changed && <button type="button" onClick={() => updateSettings(DEFAULT_SETTINGS)} className="text-xs text-t3 hover:text-t1">恢复默认</button>}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
        <span className={clsx("text-xs", err ? "text-bad" : "text-t3")}>
          {err ?? `${user ? "" : "需要登录 · "}约 5 分钟可以试玩`}
        </span>
        <label className="flex items-center gap-2 text-xs text-t3">
          这一步用
          <select aria-label="这一步用的接口" value={provider} disabled={busy}
            onChange={(e) => setProvider(e.target.value as ApiChoice)}
            className="h-9 rounded-lg border border-line bg-sunk px-2 text-sm text-t1">
            {API_CHOICES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </label>
        <button type="submit" disabled={busy} className="btn-gold h-[46px] pl-6 pr-[18px]">
          <span className="text-[15px]">{busy ? "正在落笔" : "开始创作"}</span>
          <span className="kbd">CTRL ENTER</span>
        </button>
      </div>
    </form>
    </div>
  );
}
