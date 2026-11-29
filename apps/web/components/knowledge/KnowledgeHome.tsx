"use client";
// 知识库页（ToB 技术设计第 11 节）：知识库列表 → 详情（文件、上传、处理进度、分类和知识点清单可编辑、被哪些故事使用）。
// 版式像一本制度手册：左侧书架和目录，右侧台账式数字、按分类编号的知识点条目；制度原文默认收起，点开再看。
// 知识库挂在作者账号下，处理一次，所有故事复用；制作故事时由作者自己选择引入哪些。
import clsx from "clsx";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { LoadingRing } from "@/components/ui/Decor";
import { CommitInput, Input } from "@/components/ui/Field";
import { ConfirmDialog, Modal } from "@/components/ui/Overlay";
import { TopToast } from "@/components/ui/Misc";
import { ApiError, friendly, kb } from "@/lib/api";
import type { KbCategory, KbChunk, KbOutline, KbPoint, KbSource, KnowledgeBase } from "@/lib/types";

const STATUS: Record<string, { zh: string; c: string }> = {
  empty: { zh: "还没有文件", c: "text-t3" }, indexing: { zh: "处理中", c: "text-goldtext" },
  ready: { zh: "已就绪", c: "text-t2" }, failed: { zh: "处理失败", c: "text-bad" },
};
const KIND: Record<string, { zh: string; c: string }> = {
  rule: { zh: "规定", c: "text-bad" }, red_flag: { zh: "红旗信号", c: "text-goldtext" }, procedure: { zh: "流程", c: "text-good" },
  definition: { zh: "定义", c: "text-t2" }, example: { zh: "情形", c: "text-t2" },
};
const STEPS = [["parse", "解析"], ["chunk", "分块"], ["embed", "向量化"], ["points", "总结知识点"]] as const;
const CN = ["壹", "贰", "叁", "肆", "伍", "陆", "柒", "捌", "玖", "拾", "拾壹", "拾贰", "拾叁", "拾肆", "拾伍", "拾陆"];
const cn = (i: number) => CN[i] ?? String(i + 1);
const two = (n: number) => String(n).padStart(2, "0");
const lines = (s: KbSource) => (s.lines[0] === s.lines[1] ? `第 ${s.lines[0]} 行` : `第 ${s.lines[0]}–${s.lines[1]} 行`);

function KbNav({ title, items, current, onPick }: { title: string; items: KnowledgeBase[]; current: string | null; onPick: (id: string) => void }) {
  if (!items.length) return null;
  return (
    <section className="mb-4">
      <h2 className="m-0 mb-1 text-xs font-semibold text-t3">{title}</h2>
      <ol className="m-0 list-none border-t border-line p-0">
        {items.map((k) => {
          const on = current === k.id;
          const st = STATUS[k.status] ?? STATUS.empty;
          const step = STEPS.findIndex(([s]) => s === k.progress?.step);
          return (
            <li key={k.id} className="border-b border-line">
              <button type="button" onClick={() => onPick(k.id)} aria-current={on ? "true" : undefined}
                className="block w-full bg-transparent py-3.5 text-left">
                <span className={clsx("block text-sm", on ? "font-semibold text-t1" : "text-t2")}>{k.name}</span>
                <span className="block text-[13px] text-t3">
                  {k.domain ? `${k.domain} · ` : ""}
                  <span className={st.c}>{k.status === "indexing" && step >= 0 ? `处理中 · 第 ${step + 1} 步，共 4 步` : st.zh}</span>
                  {k.status === "ready" && ` · ${k.points} 个知识点`}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** 小号大写的英文眉题 + 宋体标题 */
function Kicker({ en, children }: { en: string; children?: React.ReactNode }) {
  return (
    <>
      <div className="text-xs text-t3" style={{ fontWeight: 600 }}>{en}</div>
      {children}
    </>
  );
}

export function KnowledgeHome() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["kb"], queryFn: kb.list,
    refetchInterval: (q) => ((q.state.data as KnowledgeBase[] | undefined)?.some((k) => k.status === "indexing") ? 2000 : false) });
  const [sel, setSel] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: "info" | "warn"; at: number } | null>(null);
  const say = (text: string, tone: "info" | "warn" = "info") => setToast({ text, tone, at: Date.now() });
  const current = sel ?? list.data?.[0]?.id ?? null;
  const outline = useQuery<KbOutline>({ queryKey: ["kb", current, "outline"], queryFn: () => kb.outline(current!), enabled: !!current,
    refetchInterval: (s) => ((s.state.data as KbOutline | undefined)?.kb.status === "indexing" ? 2000 : false) });

  return (
    <div className="flex items-start gap-[18px] px-[30px] pb-10 pt-[26px]">
      <aside className="panel sticky top-8 w-[248px] shrink-0 px-4 py-5">
        <Kicker en="LIBRARY">
          <h1 className="m-0 mb-3 mt-1 text-lg font-semibold text-t1">知识库</h1>
        </Kicker>
        {list.isLoading && <LoadingRing size={22} />}
        <KbNav title="样例知识库" items={(list.data ?? []).filter((k) => k.sample)} current={current} onPick={setSel} />
        <KbNav title="我的知识库" items={(list.data ?? []).filter((k) => !k.sample)} current={current} onPick={setSel} />
        <button type="button" onClick={() => setCreating(true)} className="btn-glass mt-3 h-9 w-full text-[13px]"
         >＋ 新建知识库</button>

        {outline.data && outline.data.categories.some((c) => c.points.length) && <Contents categories={outline.data.categories} />}
      </aside>

      <main className="panel min-w-0 flex-1 px-7 pb-8 pt-6">
        {current && outline.data ? (
          <KbDetail key={current} o={outline.data} say={say}
            onChanged={() => { void qc.invalidateQueries({ queryKey: ["kb"] }); }}
            onDeleted={() => { setSel(null); void qc.invalidateQueries({ queryKey: ["kb"] }); }} />
        ) : current ? (
          <div className="flex justify-center py-24"><LoadingRing size={32} /></div>
        ) : !list.isLoading && (
          <div className="border-t border-line pt-10">
            <Kicker en="KNOWLEDGE BASE">
              <h2 className="m-0 mt-1 text-[28px] font-semibold text-t1">还没有知识库</h2>
            </Kicker>
            <p className="mt-3 max-w-[560px] text-t2">新建一个知识库，上传企业制度、法规指引（TXT）。系统会切块、向量化并总结知识点；处理一次，所有故事都能引用。</p>
            <button type="button" onClick={() => setCreating(true)} className="btn-gold mt-6 h-12 px-6 text-[15px]">新建知识库</button>
          </div>
        )}
      </main>
      <CreateDialog open={creating} onClose={() => setCreating(false)} onCreated={(k) => { setSel(k.id); void qc.invalidateQueries({ queryKey: ["kb"] }); }} />
      <TopToast toast={toast} />
    </div>
  );
}

/** 目录：分类名到知识点数之间用点线连起来，点击跳到对应章节 */
function Contents({ categories }: { categories: KbCategory[] }) {
  return (
    <nav aria-label="目录" className="mt-12">
      <Kicker en="CONTENTS">
        <h2 className="m-0 mb-2 mt-1 text-base font-semibold text-t1">目录</h2>
      </Kicker>
      <ol className="m-0 list-none p-0 text-sm">
        {categories.map((c, i) => (
          <li key={c.id ?? c.name} className="flex items-baseline gap-2 py-[7px]">
            <span className="w-[22px] shrink-0 text-t3">{cn(i)}</span>
            <a href={`#cat-${i}`} className="min-w-0 truncate text-t1 hover:text-teal">{c.name}</a>
            <span aria-hidden className="flex-1 border-b border-dotted border-line2" style={{ transform: "translateY(-4px)" }} />
            <span className="num text-t3">{c.points.length}</span>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function CreateDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (k: KnowledgeBase) => void }) {
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async () => {
    if (!name.trim()) return setErr("给知识库起个名字");
    setBusy(true);
    try { const k = await kb.create(name.trim(), domain.trim()); onCreated(k); onClose(); setName(""); setDomain(""); setErr(null); }
    catch (e) { setErr(friendly(e)); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="新建知识库" footer={<><Button onClick={onClose}>取消</Button><Button variant="solid" busy={busy} onClick={() => void submit()}>创建</Button></>}>
      <div className="flex flex-col gap-4">
        <label className="block"><span className="tag mb-2 block">名称</span><Input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="员工商业行为准则" /></label>
        <label className="block"><span className="tag mb-2 block">领域</span><Input value={domain} maxLength={40} onChange={(e) => setDomain(e.target.value)} placeholder="金融合规" /></label>
        {err && <span className="text-xs text-bad">{err}</span>}
      </div>
    </Modal>
  );
}

function KbDetail({ o, say, onChanged, onDeleted }: { o: KbOutline; say: (t: string, tone?: "info" | "warn") => void; onChanged: () => void; onDeleted: () => void }) {
  const qc = useQueryClient();
  const { kb: k, documents, categories, used_by } = o;
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [del, setDel] = useState<null | { stories?: { story_id: string; title: string }[] }>(null);
  const refresh = () => { onChanged(); void qc.invalidateQueries({ queryKey: ["kb", k.id, "outline"] }); };
  const points = categories.flatMap((c) => c.points);
  const rules = points.filter((p) => p.must_rule).length;
  const sections = documents.reduce((a, d) => a + d.sections, 0);
  const readonly = !!k.sample && k.mine !== true;

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      for (const f of Array.from(files)) {
        if (!f.name.toLowerCase().endsWith(".txt")) { say(`「${f.name}」不是 TXT 文件，已跳过`, "warn"); continue; }
        if (f.size > 5 * 1024 * 1024) { say(`「${f.name}」超过 5 MB`, "warn"); continue; }
        const r = await kb.upload(k.id, f.name, toBase64(await f.arrayBuffer()));
        say(r.duplicate ? `「${f.name}」之前上传过，不重复处理` : `已上传「${f.name}」，正在处理`);
      }
    } catch (e) { say(friendly(e), "warn"); } finally { setUploading(false); if (fileRef.current) fileRef.current.value = ""; refresh(); }
  };
  const remove = async (force = false) => {
    try { await kb.remove(k.id, force); setDel(null); onDeleted(); say("已删除知识库"); }
    catch (e) {
      if (e instanceof ApiError && e.code === "kb_in_use") setDel({ stories: e.details?.stories ?? [] });
      else say(friendly(e), "warn");
    }
  };

  return (
    <div>
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div className="min-w-0 flex-1">
          <Kicker en={readonly ? "SAMPLE" : "KNOWLEDGE BASE"} />
          {readonly ? (
            <h2 className="m-0 px-1 py-1 text-[30px] font-semibold leading-[1.2] text-t1">{k.name}</h2>
          ) : (
            <CommitInput value={k.name} maxLength={40} aria-label="知识库名称"
              className="!h-auto w-full !border-transparent !bg-transparent !px-1 !py-1 !text-[30px] font-semibold !leading-[1.2] text-t1 !shadow-none hover:!border-line focus:!border-teal"
              onCommit={(v) => v.trim() && void kb.patch(k.id, { name: v.trim() }).then(refresh).catch((e) => say(friendly(e), "warn"))} />
          )}
          <div className="mt-2 flex flex-wrap items-baseline gap-x-2 text-t2">
            {readonly ? (
              <span className="px-2.5 text-[13px] text-t2">{k.domain || "样例知识库"}</span>
            ) : (
              <CommitInput value={k.domain} maxLength={40} placeholder="填写领域，例如金融合规" aria-label="领域"
                className="!h-7 w-[8em] !border-transparent !bg-sunk !px-2.5 !text-[13px] text-t2 !shadow-none hover:!border-line focus:!border-teal"
                onCommit={(v) => void kb.patch(k.id, { domain: v.trim() }).then(refresh).catch((e) => say(friendly(e), "warn"))} />
            )}
            <span className="text-[13px] text-t3">· 来源于 {documents.length} 份文件{readonly ? " · 可以查看和引用" : ""}</span>
          </div>
        </div>
        <div className="flex gap-3">
          {!readonly && (
            <>
              <input ref={fileRef} type="file" accept=".txt,text/plain" multiple className="hidden" onChange={(e) => void upload(e.target.files)} />
              {k.status === "failed" && (
                <button type="button" onClick={() => void kb.reindex(k.id).then(refresh).catch((e) => say(friendly(e), "warn"))}
                  className="btn-glass h-10 px-4 text-sm">重新处理</button>
              )}
              <button type="button" disabled={uploading} onClick={() => fileRef.current?.click()} className="btn-gold h-10 px-5 text-sm">
                {uploading ? "正在上传" : "上传 TXT"}
              </button>
              <button type="button" aria-label="删除知识库" onClick={() => setDel({})}
                className="flex h-10 w-10 items-center justify-center rounded-[12px] border border-[color-mix(in_srgb,var(--ember)_40%,transparent)] bg-[var(--soft-bad)] text-bad hover:bg-[color-mix(in_srgb,var(--ember)_18%,transparent)]">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
              </button>
            </>
          )}
        </div>
      </header>

      <dl className="inset m-0 mt-6 grid overflow-hidden" style={{ gridTemplateColumns: "repeat(5, minmax(0, 1fr))" }}>
        {([["知识分类", categories.filter((c) => c.id).length, ""], ["知识点", points.length, ""], ["硬性规定", rules, "text-bad"],
          ["原文小节", sections, ""], ["在用故事", used_by.length, ""]] as [string, number, string][]).map(([label, v, c], i) => (
          <div key={label} className={clsx("px-5 py-4", i > 0 && "border-l border-line")}>
            <dt className="text-xs text-t3">{label}</dt>
            <dd className={clsx("num m-0 mt-1.5 text-[30px] font-medium leading-none text-t1", c)}>{k.status === "indexing" && i < 3 && !v ? "—" : v}</dd>
          </div>
        ))}
      </dl>

      {k.status === "indexing" && <Progress k={k} sections={sections} />}
      {k.status === "failed" && <p className="mt-5 rounded-2xl bg-[var(--soft-bad)] px-4 py-2.5 text-sm text-bad">{k.error}</p>}

      {categories.map((c, i) => <CategorySection key={c.id ?? c.name} c={c} i={i} all={points} onSaved={refresh} say={say} indexing={k.status === "indexing"} readonly={readonly} />)}
      {!categories.length && k.status !== "indexing" && (
        <p className="mt-12 text-t2">还没有知识点。上传 TXT 后，AI 会逐节总结知识点，供制作故事时选择。用 # 写一级章节（会成为分类）、## 写小节、空行分段，效果最好。</p>
      )}

      <section aria-labelledby="kb-files" className="mt-12">
        <h2 id="kb-files" className="m-0 text-[19px] font-semibold text-t1">来源文件</h2>
        <div className="mt-3.5 border-t border-line">
          {documents.map((d) => (
            <div key={d.id} className="grid items-center gap-4 border-b border-line py-4 text-sm" style={{ gridTemplateColumns: "minmax(0,1fr) 110px 120px 110px 80px 64px" }}>
              <span className="truncate text-sm font-medium text-t1">{d.title}</span>
              <span className="font-mono text-t2">{d.lines.toLocaleString()} 行</span>
              <span className="font-mono text-t2">{d.chars.toLocaleString()} 字</span>
              <span className="font-mono text-t2">{d.sections} 个小节</span>
              <span className={clsx("text-[13px]", d.status === "ready" ? "text-t2" : d.status === "failed" ? "text-bad" : "text-goldtext")}>
                {d.status === "ready" ? "已处理" : d.status === "failed" ? "失败" : "待处理"}
              </span>
              {!readonly ? (
                <button type="button" className="bg-transparent py-2 text-right text-bad hover:underline"
                  onClick={() => void kb.removeDocument(d.id).then(() => { refresh(); say("已删除文件，正在更新知识点"); }).catch((e) => say(friendly(e), "warn"))}>
                  删除
                </button>
              ) : <span />}
            </div>
          ))}
          <p className="m-0 mt-4 text-sm text-t2">
            {readonly ? "样例知识库供所有用户查看和引用，内容由原作者维护。"
              : documents.length ? "点击上方「上传 TXT」追加文件。已处理过的内容不会重复计费，你改过的知识点不会被覆盖。"
              : "还没有文件。上传 TXT（UTF-8 或 GB18030），单个文件不超过 5 MB。"}
          </p>
        </div>
      </section>

      <section aria-labelledby="kb-used" className="mt-10">
        <h2 id="kb-used" className="m-0 text-[19px] font-semibold text-t1">引用它的故事</h2>
        <div className="mt-3.5 border-t border-line pt-4">
          {!used_by.length ? <p className="m-0 text-sm text-t2">还没有故事引用这个知识库。在首页「高级设置」或角色页里选择引入。</p> : (
            <ul className="m-0 flex list-none flex-wrap gap-x-8 gap-y-2 p-0">
              {used_by.map((u) => <li key={u.story_id}><Link href={`/studio/${u.story_id}`} className="text-sm font-medium text-t1 hover:text-teal">{u.title} →</Link></li>)}
            </ul>
          )}
        </div>
      </section>

      <ConfirmDialog open={!!del} onClose={() => setDel(null)} title="删除知识库" danger confirmText={del?.stories?.length ? "解除关联并删除" : "删除"}
        onConfirm={() => void remove(!!del?.stories?.length)}
        message={del?.stories?.length
          ? `这些草稿故事引用了它：${del.stories.map((s) => `「${s.title}」`).join("、")}。删除会先解除关联（已发布的故事不受影响）。`
          : "删除后文件、分块和知识点都会清除，不能恢复。已发布的故事不受影响。"} />
    </div>
  );
}

/** 处理进度：四步像目录一样排开，已完成 / 进行中 / 未开始 */
function Progress({ k, sections }: { k: KnowledgeBase; sections: number }) {
  const st = k.progress ?? {};
  const cur = Math.max(0, STEPS.findIndex(([s]) => s === st.step));
  const pct = st.total ? Math.round(((st.done ?? 0) / st.total) * 100) : null;
  return (
    <section aria-label="处理进度" className="mt-11 border-t border-line">
      <ol className="m-0 list-none p-0">
        {STEPS.map(([key, zh], i) => {
          const done = i < cur, now = i === cur;
          return (
            <li key={key} className="border-b border-line py-5">
              <div className="grid items-baseline gap-6" style={{ gridTemplateColumns: "56px 180px minmax(0,1fr) 140px" }}>
                <span className={clsx("text-xl font-semibold", done ? "text-good" : now ? "text-t1" : "text-t4")}>{cn(i)}</span>
                <span className={clsx("text-base", now ? "font-semibold text-t1" : done ? "font-medium text-t1" : "text-t3")}>{zh}</span>
                <span className={clsx("min-w-0 truncate", now ? "text-t1" : "text-t3")}>
                  {now ? st.label ?? "正在处理" : done ? (key === "chunk" && sections ? `切成 ${sections} 个小节` : "已完成") : "等待中"}
                </span>
                <span className={clsx("text-right font-mono text-[13px]", done ? "text-good" : now ? "text-goldtext" : "text-t3")}>
                  {done ? "完成" : now ? (st.total ? `${st.done ?? 0} / ${st.total}` : "进行中") : "—"}
                </span>
              </div>
              {now && (
                <div className="ml-20 mt-3.5 h-1.5 overflow-hidden rounded-full bg-sunk">
                  <div className={clsx("h-1.5 rounded-full bg-teal", pct === null && "shimmer")} style={{ width: `${pct ?? 35}%`, transition: "width 600ms var(--ease)" }} />
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <p className="m-0 mt-3 text-[13px] text-t3">第一次处理通常需要 1–3 分钟，可以离开这个页面，处理会在后台继续。</p>
    </section>
  );
}

function CategorySection({ c, i, all, onSaved, say, indexing, readonly }:
  { c: KbCategory; i: number; all: KbPoint[]; onSaved: () => void; say: (t: string, tone?: "info" | "warn") => void; indexing: boolean; readonly?: boolean }) {
  const rules = c.points.filter((p) => p.must_rule).length;
  return (
    <section id={`cat-${i}`} aria-labelledby={`cat-h-${i}`} className="mt-10 scroll-mt-8">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <h2 id={`cat-h-${i}`} className="m-0 flex min-w-0 items-baseline text-xl font-semibold text-t1">
          <span className="mr-3 shrink-0 text-t3">{cn(i)}</span>
          {c.id && !readonly ? (
            <CommitInput value={c.name} maxLength={40} aria-label="分类名称"
              className="!h-auto min-w-0 !border-transparent !bg-transparent !px-1 !py-0 !text-xl font-semibold text-t1 !shadow-none hover:!border-line focus:!border-teal"
              onCommit={(v) => v.trim() && void kb.patchCategory(c.id!, { name: v.trim() }).then(onSaved).catch((e) => say(friendly(e), "warn"))} />
          ) : c.name}
        </h2>
        <span className="text-xs text-t3">{c.points.length ? `${c.points.length} 个知识点${rules ? `，其中 ${rules} 条硬性规定` : ""}` : indexing ? "正在总结…" : "暂无知识点"}</span>
      </div>
      <ol className="m-0 mt-5 list-none border-t border-line p-0">
        {c.points.map((p, j) => <PointRow key={p.id} p={p} no={`${two(i + 1)}·${two(j + 1)}`} onSaved={onSaved} say={say} readonly={readonly} />)}
        {!c.points.length && indexing && [0, 1].map((n) => (
          <li key={n} className="grid gap-6 border-b border-line py-6" style={{ gridTemplateColumns: "56px minmax(0,1fr)" }}>
            <span className="font-mono text-[13px] text-t4">{two(i + 1)}·{two(n + 1)}</span>
            <div><div className="shimmer h-5 w-1/3 bg-line" /><div className="shimmer mt-3 h-4 w-2/3 bg-line" /></div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function PointRow({ p, no, onSaved, say, readonly }: { p: KbPoint; no: string; onSaved: () => void; say: (t: string, tone?: "info" | "warn") => void; readonly?: boolean }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const save = (body: Parameters<typeof kb.patchPoint>[1]) => void kb.patchPoint(p.id, body).then(onSaved).catch((e) => say(friendly(e), "warn"));
  const kind = KIND[p.kind] ?? { zh: p.kind, c: "text-t2" };
  return (
    <li className="border-b border-line py-6">
      <div className="grid gap-6" style={{ gridTemplateColumns: "56px minmax(0,1fr) 200px" }}>
        <span className="num pt-1.5 text-xs text-t3">{no}</span>
        <div className="min-w-0">
          {editing ? (
            <div className="flex flex-col gap-3">
              <CommitInput value={p.title} maxLength={40} aria-label="知识点标题" className="!text-base font-semibold text-t1" onCommit={(v) => v.trim() && save({ title: v.trim() })} />
              <CommitInput multiline value={p.summary} maxLength={400} aria-label="说明" className="overflow-hidden !text-[15px] text-t2" onCommit={(v) => save({ summary: v })} />
              <label className="flex items-baseline gap-3 text-[13px] text-t3">
                <span className="shrink-0">硬性规定</span>
                <CommitInput value={p.must_rule ?? ""} maxLength={400} placeholder="没有就留空" aria-label="硬性规定" className="!h-8 min-w-0 flex-1 !text-[14px] text-bad" onCommit={(v) => save({ must_rule: v })} />
              </label>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1">
                <h3 className="m-0 text-base font-semibold text-t1">{p.title}</h3>
                <span className={clsx("text-xs", kind.c)}>{kind.zh}</span>
                {p.edited_by_author && <span className="text-xs text-t3">· 已由你修改</span>}
                {p.stale && <span className="text-xs text-bad">· 来源文件已删除</span>}
              </div>
              <p className="m-0 mt-1.5 text-sm leading-[1.75] text-t2">{p.summary}</p>
              {p.must_rule && <p className="m-0 mt-2 text-sm text-bad">硬性规定：{p.must_rule}</p>}
            </>
          )}
        </div>
        <div className="pt-1.5 text-xs text-t3">
          {p.sources[0] && (
            <>
              <div className="truncate font-mono" title={p.sources[0].path}>{p.sources[0].path}</div>
              <div className="font-mono">{lines(p.sources[0])}{p.sources.length > 1 ? ` 等 ${p.sources.length} 处` : ""}</div>
            </>
          )}
          <div className="mt-2.5 flex gap-4">
            {!!p.sources.length && (
              <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="bg-transparent py-1 font-medium text-teal hover:text-t1">
                {open ? "收起原文" : "查看原文"}
              </button>
            )}
            {!readonly && (
              <button type="button" onClick={() => setEditing((v) => !v)} aria-pressed={editing}
                className={clsx("bg-transparent py-1", editing ? "text-t1 hover:text-goldtext" : "text-t2 hover:text-t1")}>
                {editing ? "完成" : "编辑"}
              </button>
            )}
          </div>
        </div>
      </div>
      {open && (
        <div className="mt-4 grid gap-6" style={{ gridTemplateColumns: "56px minmax(0,1fr)" }}>
          <span />
          <div className="flex flex-col gap-4">{p.sources.map((s) => <SourcePassage key={s.chunk_id} s={s} rule={p.must_rule} />)}</div>
        </div>
      )}
    </li>
  );
}

/** 展开后的制度原文：所在小节全文，被引用的段落加底色，硬性规定那一句加重 */
function SourcePassage({ s, rule }: { s: KbSource; rule: string | null }) {
  const q = useQuery<KbChunk>({ queryKey: ["kb-chunk", s.chunk_id], queryFn: () => kb.chunk(s.chunk_id), staleTime: 300_000 });
  const c = q.data;
  return (
    <figure className="sunk m-0 px-4 py-3">
      <figcaption className="text-xs text-t3">{s.doc} · {s.path} · {lines(s)}</figcaption>
      {!c ? <div className="mt-2"><LoadingRing size={18} /></div> : (
        <blockquote className="m-0 mt-2 whitespace-pre-wrap text-sm leading-[1.85] text-t2">
          <Highlighted c={c} rule={rule} />
        </blockquote>
      )}
    </figure>
  );
}

function Highlighted({ c, rule }: { c: KbChunk; rule: string | null }) {
  const a = c.char_start - c.section_start, b = a + c.text.length;
  const sec = c.section_text;
  const mark = (t: string) => {
    const i = rule ? t.indexOf(rule) : -1;
    return i < 0 ? t : <>{t.slice(0, i)}<strong className="text-t1" style={{ fontWeight: 600 }}>{rule}</strong>{t.slice(i + rule!.length)}</>;
  };
  if (a < 0 || b > sec.length) return <span className="text-t1">{mark(c.text)}</span>;
  return <>{sec.slice(0, a)}<span className="text-t1" style={{ boxShadow: "inset 0 -0.5em 0 rgba(200,164,100,0.22)" }}>{mark(sec.slice(a, b))}</span>{sec.slice(b)}</>;
}

/** 出处原文弹窗（工坊节点抽屉里用）：被引用段落所在小节全文，段落高亮 */
export function SourceDialog({ chunkId, onClose, quote }: { chunkId: string | null; onClose: () => void; quote?: string }) {
  const q = useQuery<KbChunk>({ queryKey: ["kb-chunk", chunkId], queryFn: () => kb.chunk(chunkId!), enabled: !!chunkId });
  const c = q.data;
  let body: React.ReactNode = null;
  if (c) {
    const a = c.char_start - c.section_start, b = a + c.text.length;
    const sec = c.section_text;
    const hl = (t: string) => {
      if (!quote) return t;
      const i = t.indexOf(quote);
      return i < 0 ? t : <>{t.slice(0, i)}<mark className="bg-transparent font-semibold text-goldtext">{quote}</mark>{t.slice(i + quote.length)}</>;
    };
    body = a >= 0 && b <= sec.length
      ? <>{sec.slice(0, a)}<span className="text-t1" style={{ boxShadow: "inset 0 -0.45em 0 rgba(200,164,100,0.22)" }}>{hl(sec.slice(a, b))}</span>{sec.slice(b)}</>
      : hl(c.text);
  }
  return (
    <Modal open={!!chunkId} onClose={onClose} title="制度原文" width={620}>
      {!c ? <LoadingRing size={24} /> : (
        <div className="flex flex-col gap-3">
          <span className="font-mono text-[11px] text-t3">{c.doc} · {c.path} · 第 {c.lines[0]}{c.lines[1] !== c.lines[0] ? `–${c.lines[1]}` : ""} 行</span>
          <p className="m-0 whitespace-pre-wrap text-[14px] leading-[1.9] text-t2">{body}</p>
        </div>
      )}
    </Modal>
  );
}
