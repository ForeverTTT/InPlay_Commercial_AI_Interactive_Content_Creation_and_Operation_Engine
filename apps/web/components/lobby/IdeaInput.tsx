"use client";
// 想法输入框（界面设计 5.2）：一条暗金底线；衬线 20 号；自动增高，最多 4 行；Enter 发送，Shift+Enter 换行
import clsx from "clsx";
import { motion } from "framer-motion";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { friendly, stories } from "@/lib/api";
import { useIdentity } from "@/lib/identity/IdentityProvider";
import { LIMITS } from "@inplay/story-schema";

const EXAMPLES = [
  "一个刚到德国的留学生，第一周差点遇到租房诈骗……",
  "在泉州老城迷路的游客，跟着一张旧明信片找到了一家百年茶铺",
  "新入职的护士第一次独自值夜班，病房里响起了呼叫铃",
  "毕业前一晚，四个室友决定把藏了四年的秘密说出来",
  "一位外卖骑手在暴雨夜收到一张奇怪的订单",
];

export const IDEA_KEY = "inplay.transition.idea";
const PENDING_KEY = "inplay.pending_idea";

export function IdeaInput() {
  const router = useRouter();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState("");
  const [ex, setEx] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [lifting, setLifting] = useState(false);
  const { user } = useIdentity();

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
    const t = setInterval(() => setEx((i) => (i + 1) % EXAMPLES.length), 4000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    const lh = 34;
    el.style.height = `${Math.min(el.scrollHeight, lh * 4 + 12)}px`;
  }, [value]);

  const len = value.trim().length;
  const ok = len >= LIMITS.IDEA_MIN && len <= LIMITS.IDEA_MAX;

  async function submit() {
    if (busy) return;
    if (!ok) {
      setErr(len < LIMITS.IDEA_MIN ? `再多写几个字吧（至少 ${LIMITS.IDEA_MIN} 个字）` : `想法最多 ${LIMITS.IDEA_MAX} 个字`);
      return;
    }
    if (!user) {
      // 创作需要登录：先记下这句想法，登录后回到大厅继续
      try { sessionStorage.setItem(PENDING_KEY, value.trim()); } catch { /* 忽略 */ }
      router.push(`/login?next=${encodeURIComponent("/#idea")}`);
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const r = await stories.create(value.trim());
      try { sessionStorage.setItem(IDEA_KEY, value.trim()); } catch { /* 忽略 */ }
      setLifting(true); // 这句话"浮起"，然后过渡到故事工坊
      setTimeout(() => router.push(`/studio/${r.story.id}?step=characters`), 420);
    } catch (e) {
      setErr(friendly(e));
      setBusy(false);
    }
  }

  return (
    <div id="idea" className="w-full max-w-[880px]">
      <motion.div
        animate={lifting ? { y: -180, opacity: 0 } : { y: 0, opacity: 1 }}
        transition={{ duration: 0.42, ease: [0.2, 0.8, 0.2, 1] }}
        className="flex items-end gap-6 border-b border-gold pb-2"
      >
        <textarea
          ref={ref}
          value={value}
          rows={1}
          maxLength={LIMITS.IDEA_MAX + 20}
          disabled={busy}
          aria-label="你的想法"
          onChange={(e) => { setValue(e.target.value); setErr(null); }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void submit();
            }
          }}
          placeholder=""
          className="min-h-[34px] flex-1 resize-none bg-transparent font-serif text-lg leading-[34px] text-t1 outline-none"
        />
        <button onClick={submit} disabled={busy}
          className={clsx("shrink-0 pb-1 font-serif text-lg transition-colors duration-fast", busy ? "text-t3" : "text-gold hover:text-goldhi")}>
          {busy ? "正在落笔" : "开始"}
        </button>
      </motion.div>
      <div className="relative mt-3 h-6 text-sm">
        {err ? (
          <p className="text-ember">{err}</p>
        ) : value ? (
          <p className="text-t3"><span className="num">{len}</span> / {LIMITS.IDEA_MAX} · Enter 开始，Shift + Enter 换行</p>
        ) : (
          <p key={ex} className="fade-in text-t3">例：{EXAMPLES[ex]}</p>
        )}
      </div>
    </div>
  );
}
