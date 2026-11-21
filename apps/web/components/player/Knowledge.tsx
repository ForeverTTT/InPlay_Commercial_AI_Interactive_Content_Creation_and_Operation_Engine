"use client";
// 播放器里的知识库部分（ToB 技术设计 8.2）：原话选项的出处、填写题、出局说明、结局复盘。数据全部来自发布快照。
import clsx from "clsx";
import { useState } from "react";
import type { RecapItem, VerdictNote } from "@/lib/player/engine";
import type { Interaction, SnapshotCite, SnapshotKnowledge } from "@/lib/types";

export const VERDICT: Record<string, { zh: string; c: string; txt: string }> = {
  compliant: { zh: "合规", c: "var(--moss)", txt: "text-good" },
  risky: { zh: "有风险", c: "var(--gold)", txt: "text-goldtext" },
  violation: { zh: "违规", c: "var(--ember)", txt: "text-bad" },
  neutral: { zh: "中性", c: "var(--text-3)", txt: "text-t3" },
};

/** 原文段落，引用部分高亮 */
export function SourceText({ k, cite }: { k?: SnapshotKnowledge | null; cite: SnapshotCite }) {
  const src = k?.sources[cite.source];
  if (!src) return <p className="m-0 text-[13px] leading-relaxed text-t2">「{cite.quote}」</p>;
  const [a, b] = cite.span ?? [-1, -1];
  const text = src.text;
  const ok = a >= 0 && b > a && b <= text.length;
  return (
    <div className="flex flex-col gap-1.5">
      <p className="m-0 whitespace-pre-wrap text-[13px] leading-relaxed text-t2">
        {ok ? <>{text.slice(0, a)}<mark className="bg-transparent text-goldtext" style={{ boxShadow: "inset 0 -0.45em 0 rgba(200,164,100,0.25)" }}>{text.slice(a, b)}</mark>{text.slice(b)}</> : text}
      </p>
      <span className="font-mono text-[10px] text-t3" style={{ letterSpacing: "0.08em" }}>
        {src.doc} · {src.path} · 第 {src.lines[0]}{src.lines[1] !== src.lines[0] ? `–${src.lines[1]}` : ""} 行
      </span>
    </div>
  );
}

/** 选项文字就是制度原文：引文样式 + 小字出处 */
export function QuoteNote({ k, cite }: { k?: SnapshotKnowledge | null; cite: SnapshotCite }) {
  const src = k?.sources[cite.source];
  return (
    <span className="mt-1 block max-w-[380px] text-right text-[12px] leading-snug text-t3">
      「{cite.quote}」{src && <span className="font-mono text-[10px]"> —— {src.path}</span>}
    </span>
  );
}

/** 填写题：输入框 + 提交，判分在本地完成 */
export function InputQuestion({ interaction, disabled, onSubmit }: { interaction: Interaction; disabled: boolean; onSubmit: (text: string) => void }) {
  const [text, setText] = useState("");
  return (
    <form className="glass flex flex-col gap-3 p-5 rise" onSubmit={(e) => { e.preventDefault(); if (text.trim() && !disabled) onSubmit(text); }}
      onClick={(e) => e.stopPropagation()}>
      <span className="kicker">YOUR ANSWER · 写下你的做法</span>
      <p className="m-0 text-[15px] leading-relaxed text-t1">{interaction.prompt || "写下你接下来会怎么做"}</p>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={300} disabled={disabled} autoFocus
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (text.trim() && !disabled) onSubmit(text); } }}
        placeholder="用一两句话写下你的处理方式" className="underline-input min-h-[84px] resize-none py-2 text-sm leading-[1.7]" />
      <div className="flex items-center justify-between">
        <span className="font-mono text-[10px] text-t3" style={{ letterSpacing: "0.1em" }}>只在本机判分，不会上传你写的内容</span>
        <button type="submit" disabled={disabled || !text.trim()} className="btn-gold h-10 px-5 text-sm">提交</button>
      </div>
    </form>
  );
}

/** 出局说明：原因 + 违反的规定 + 原文出处（点开看原文段落） */
export function GameoverCard({ reason, cite, rule, k }: { reason: string | null | undefined; cite: SnapshotCite | null | undefined; rule: string | null; k?: SnapshotKnowledge | null }) {
  const [open, setOpen] = useState(false);
  return (
    <section aria-label="出局原因" className="glass mt-8 w-full max-w-[720px] px-6 py-5 text-left rise" style={{ animationDelay: "420ms", boxShadow: "0 0 0 1px var(--ember)" }}>
      <span className="font-mono text-[10px] text-bad" style={{ letterSpacing: "0.24em" }}>WHY · 出局原因</span>
      <p className="m-0 mt-2 text-[15px] leading-relaxed text-t1">{reason || "这一步违反了公司制度。"}</p>
      {rule && <p className="m-0 mt-2 text-[13px] text-t2">违反的规定：{rule}</p>}
      {cite && (
        <div className="mt-3 border-t border-line pt-3">
          <button type="button" onClick={() => setOpen((v) => !v)} className="text-[12px] text-goldtext hover:text-goldhi">
            {open ? "收起原文" : "查看制度原文"}
          </button>
          {open ? <div className="mt-2"><SourceText k={k} cite={cite} /></div> : <p className="m-0 mt-1 text-[12px] text-t3">「{cite.quote}」</p>}
        </div>
      )}
    </section>
  );
}

/** 结局复盘：本局走过的考查点 */
export function RecapList({ items, k }: { items: RecapItem[]; k?: SnapshotKnowledge | null }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!items.length) return null;
  return (
    <section aria-label="复盘" className="mt-10 w-full max-w-[880px] rise" style={{ animationDelay: "540ms" }}>
      <h3 className="m-0 mb-4 text-center font-display text-[11px] text-t3" style={{ fontWeight: 600, letterSpacing: "0.45em" }}>REVIEW · 复盘</h3>
      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {items.map((r, i) => {
          const v = VERDICT[r.verdict] ?? VERDICT.neutral;
          const src = r.source && k?.sources[r.source.source] ? r.source : null;
          return (
            <li key={i} className="glass px-4 py-3 text-left">
              <div className="flex items-baseline gap-3">
                <span className={clsx("shrink-0 px-1.5 font-mono text-[10px]", v.txt)} style={{ boxShadow: `0 0 0 1px ${v.c}`, letterSpacing: "0.1em" }}>{v.zh}</span>
                <span className="text-[13px] text-t2">「{r.scene}」</span>
                <span className="text-[14px] text-t1">{r.option}</span>
                {r.point && <span className="ml-auto shrink-0 text-[11px] text-t3">{r.point}</span>}
              </div>
              {r.rationale && <p className="m-0 mt-1.5 text-[12px] leading-relaxed text-t2">{r.rationale}</p>}
              {src && (
                <button type="button" onClick={() => setOpen(open === i ? null : i)} className="mt-1 text-[11px] text-goldtext hover:text-goldhi">
                  {open === i ? "收起依据" : "查看依据"}
                </button>
              )}
              {src && open === i && <div className="mt-2"><SourceText k={k} cite={{ ...src, quote: "", span: null }} /></div>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

const VERDICT_EN: Record<string, string> = { compliant: "COMPLIANT", risky: "RISKY", violation: "VIOLATION" };

/** 选完之后的判定：判定和你的选择 → 依据的知识点（编号 · 分类、标题、说明、硬性规定）→ 制度原文（默认收起）→ 继续 */
export function VerdictCard({ note, onContinue }: { note: VerdictNote; onContinue: () => void }) {
  const v = VERDICT[note.verdict];
  const [open, setOpen] = useState(false);
  const p = note.point;
  const src = note.source;
  const parts = src?.highlight ? src.text.split(src.highlight) : null;
  return (
    <section aria-live="polite" aria-labelledby="verdict-title" className="w-[500px] bg-bg1 px-[30px] pb-6 pt-[26px] rise"
      style={{ borderTop: `2px solid ${v.c}`, boxShadow: "0 24px 60px rgba(0,0,0,0.45)" }} onClick={(e) => e.stopPropagation()}>
      <div className="flex items-baseline justify-between">
        <h2 id="verdict-title" className="m-0 flex items-baseline gap-3">
          <span className={clsx("font-mono text-[11px]", v.txt)} style={{ letterSpacing: "0.3em" }}>{VERDICT_EN[note.verdict]}</span>
          <span className={clsx("font-serif text-xl", v.txt)} style={{ fontWeight: 900 }}>{v.zh}</span>
        </h2>
        <span className="text-xs text-t3">你的选择</span>
      </div>
      <p className="m-0 mt-2.5 font-serif text-[19px] text-t1">「{note.option}」</p>

      <div className="mt-[22px] border-t border-line pt-[18px]">
        {p ? (
          <>
            <div className="flex items-baseline gap-2.5 text-xs text-t3">
              <span style={{ letterSpacing: "0.2em" }}>依据</span>
              {p.no && <span className="font-mono text-goldtext">{p.no}</span>}
              {p.category && <span>{p.category}</span>}
            </div>
            <h3 className="m-0 mt-2 font-serif text-[21px] text-t1" style={{ fontWeight: 600 }}>{p.title}</h3>
            {p.summary && <p className="m-0 mt-2 text-sm leading-[1.8] text-t2">{p.summary}</p>}
            {p.must_rule && !open && <p className="m-0 mt-2.5 text-sm leading-[1.8] text-bad">硬性规定：{p.must_rule}</p>}
          </>
        ) : (
          <blockquote className="m-0 whitespace-pre-wrap font-serif text-[15px] leading-[1.9] text-t1">「{note.quote}」</blockquote>
        )}
        {src && (
          <>
            <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}
              className="mt-3 bg-transparent py-1.5 text-[13px] text-goldtext hover:text-goldhi" style={{ letterSpacing: "0.08em" }}>
              {open ? "收起原文 ▴" : "查看原文 ▾"}
            </button>
            {open && (
              <figure className="m-0 mt-2 max-h-[240px] overflow-y-auto border-l border-gold pb-0.5 pl-[18px] pt-3.5">
                <figcaption className="font-mono text-[11px] text-t3">{src.where}</figcaption>
                <blockquote className="m-0 mt-2.5 whitespace-pre-wrap font-serif text-[15px] leading-[1.95] text-t2">
                  {parts && parts.length > 1
                    ? <>{parts[0]}<span className="text-t1" style={{ borderBottom: `1px solid ${v.c}` }}>{src.highlight}</span>{parts.slice(1).join(src.highlight!)}</>
                    : <span className="text-t1">{src.text}</span>}
                </blockquote>
              </figure>
            )}
          </>
        )}
      </div>

      <div className="mt-[18px] flex items-center justify-between">
        <span className="font-mono text-[11px] text-t3" style={{ letterSpacing: "0.12em" }}>空格 / 回车继续</span>
        <button type="button" autoFocus onClick={onContinue} className="btn-gold h-11 px-[26px] text-[15px]" style={{ letterSpacing: "0.3em" }}>继续</button>
      </div>
    </section>
  );
}
