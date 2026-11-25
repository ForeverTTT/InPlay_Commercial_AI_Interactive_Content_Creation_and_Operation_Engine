"use client";
// 培训分析报告（ToB 技术设计 9.2）：一个模板适用所有挂了知识库的故事。统计和图表先显示，AI 文字按数据指纹缓存，
// 只在作者点"重新分析"时调用模型。打印 / 另存为 PDF 用浏览器打印（隐藏按钮和导航）。
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Decor";
import { friendly, jobs, kb } from "@/lib/api";
import { duration, int, pct } from "@/lib/format";
import type { MapData, Range, TrainingReportOut } from "@/lib/types";
import { Bars, StackBar, StoryFlow, VERDICT_COLOR } from "./Charts";
import { DataTable, Ledger } from "./Parts";

function Chapter({ no, title, children }: { no: string; title: string; children: React.ReactNode }) {
  return (
    <section className="panel mt-[18px] break-inside-avoid px-6 pb-6 pt-[22px]">
      <h2 className="m-0 mb-5 flex items-center gap-3 text-[19px] font-semibold text-t1">
        <span className="num rounded-full bg-sunk px-2 py-0.5 text-xs font-medium text-t2">{no}</span>{title}
      </h2>
      {children}
    </section>
  );
}

function AiText({ children, empty }: { children: React.ReactNode; empty: boolean }) {
  return empty
    ? <p className="m-0 flex items-center gap-2.5 text-sm text-t3"><span aria-hidden className="fluid h-6 w-6" />还没有分析文字。点右上角"生成分析"，AI 会根据上面的统计写出结论（只发送汇总数字，不含任何个人信息）。</p>
    : (
      <div className="ai-ring"><div className="ai-in flex gap-3.5 px-5 py-4">
        <span aria-hidden className="fluid mt-0.5 h-8 w-8" />
        <div className="min-w-0 flex-1 text-[15px] leading-[1.85] text-t2">{children}</div>
      </div></div>
    );
}

export function TrainingReport({ storyId, title, version, range, map }: { storyId: string; title: string; version: string | null; range: Range; map: MapData | undefined }) {
  const f = { version, range };
  const q = useQuery<TrainingReportOut>({ queryKey: ["report", storyId, version, range], queryFn: () => kb.report(storyId, f) });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const regenerate = async () => {
    setBusy(true);
    setErr(null);
    try {
      const { job } = await kb.regenerateReport(storyId, f);
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const j = await jobs.get(job.id);
        if (j.status === "done") break;
        if (j.status === "failed" || j.status === "cancelled") throw new Error(j.error ?? "分析没有成功");
      }
      await q.refetch();
    } catch (e) { setErr(e instanceof Error && !("code" in e) ? e.message : friendly(e)); } finally { setBusy(false); }
  };

  if (q.isLoading) return <Skeleton className="h-60 !rounded-[22px]" />;
  const r = q.data;
  if (!r?.stats) return <p className="panel m-0 py-16 text-center text-sm text-t3">这个故事没有引入知识库，没有培训报告。</p>;
  const st = r.stats, t = r.text;
  const points = st.categories.flatMap((c) => c.points);
  const weak = [...points].filter((p) => p.correct_rate !== null).sort((a, b) => (a.correct_rate ?? 0) - (b.correct_rate ?? 0)).slice(0, 5);

  return (
    <div className="print-report">
      <header className="flex flex-wrap items-end justify-between gap-6 px-1 pt-1">
        <div className="flex flex-col gap-1">
          <span className="kicker">TRAINING REPORT · 培训分析报告</span>
          <h1 className="m-0 text-2xl font-semibold text-t1">{title}</h1>
          <span className="text-xs text-t3">{st.domain || "企业培训"} · {range === "all" ? "全部时间" : range === "today" ? "今天" : `近 ${range.replace("d", "")} 天`}
            {r.generated_at && ` · 分析生成于 ${r.generated_at.slice(0, 16).replace("T", " ")}`}</span>
        </div>
        <div className="flex items-center gap-3 print:hidden">
          {r.stale && t && <span className="rounded-full bg-[var(--soft-warn)] px-2.5 py-0.5 text-xs text-warn">数据有变化，分析文字可能过时</span>}
          {err && <span className="text-xs text-bad">{err}</span>}
          <Button onClick={() => window.print()}>打印 / 导出 PDF</Button>
          <button type="button" disabled={busy} onClick={() => void regenerate()} className={busy ? "btn-ai h-10 px-5 text-sm shimmer" : "btn-ai h-10 px-5 text-sm"}>{t ? "重新分析" : "生成分析"}</button>
        </div>
      </header>
      {!st.sample.enough && (
        <p className="m-0 mt-4 rounded-2xl bg-[var(--soft-warn)] px-4 py-2.5 text-sm text-warn">样本不足：目前只有 {st.sample.plays} 局（少于 10 局），以下结论仅供参考。</p>
      )}

      <Chapter no="01" title="概览">
        <section className="inset grid overflow-hidden" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
          <Ledger first size={48} label="PLAYS · 游玩" value={int(st.sample.plays)} sub={`已结束 ${st.sample.finished} 局`} />
          <Ledger size={48} label="COMPLETION · 完成率" value={pct(st.sample.completion_rate)} sub="只算已经结束的局" />
          <Ledger size={48} label="GAME OVER · 出局率" value={pct(st.sample.gameover_rate)} sub={`重试改正率 ${pct(st.retry_fix_rate)}`} />
          <Ledger size={48} label="RUNTIME · 平均时长" value={st.sample.avg_duration_s === null ? "—" : duration(st.sample.avg_duration_s * 1000)} sub={`补救成功率 ${pct(st.recovery_rate)}`} />
        </section>
        <div className="mt-4"><AiText empty={!t}>{t?.overview}</AiText></div>
      </Chapter>

      <Chapter no="02" title="分类与知识点掌握度">
        <Bars groups={st.categories.map((c) => ({ label: c.category, value: c.mastery,
          items: c.points.map((p) => ({ label: p.title, value: p.correct_rate, note: p.seen ? "无考查数据" : "未遇到" })) }))} />
        <p className="mt-4 text-xs text-t3">做对率 = 该知识点的考查中选择合规选项或填写题答对的比例；低于 60% 标红。分类掌握度按遇到次数加权。</p>
      </Chapter>

      <Chapter no="03" title="薄弱点">
        <DataTable rows={weak} rowKey={(p) => p.ref} cols={[
          { key: "t", label: "知识点", render: (p) => <span className="text-t1">{p.title}</span> },
          { key: "c", label: "分类", render: (p) => p.category },
          { key: "s", label: "遇到", align: "right", render: (p) => int(p.seen) },
          { key: "r", label: "做对率", align: "right", render: (p) => <span className={(p.correct_rate ?? 1) < 0.6 ? "text-bad" : ""}>{pct(p.correct_rate)}</span> },
          { key: "v", label: "违规率", align: "right", render: (p) => pct(p.violation_rate) },
          { key: "d", label: "思考时长", align: "right", render: (p) => (p.avg_think_s === null ? "—" : `${p.avg_think_s} 秒`) },
        ]} />
        {!!st.top_mistakes.length && (
          <div className="mt-6">
            <span className="mb-2 block text-xs text-t3">最常见的错误选择</span>
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
              {st.top_mistakes.map((m, i) => (
                <li key={i} className="text-t2">「{m.scene}」选了 <span className="text-t1">「{m.option}」</span> · 占该场景选择的 {pct(m.rate)}{m.rationale && <span className="text-t3"> —— {m.rationale}</span>}</li>
              ))}
            </ul>
          </div>
        )}
        {t && t.weaknesses.length > 0 && (
          <div className="mt-6 flex flex-col gap-3">
            {t.weaknesses.map((w, i) => (
              <div key={i} className="inset px-5 py-4">
                <p className="m-0 text-base font-semibold text-t1">{w.point} <span className="text-xs font-normal text-t3">{w.category}</span></p>
                <p className="m-0 mt-1 text-[13px] text-t2">依据：{w.evidence}</p>
                <p className="m-0 mt-1 text-[13px] text-t2">诊断：{w.diagnosis}</p>
                <p className="m-0 mt-1 text-[13px] font-medium text-t1">建议：{w.recommendation}</p>
              </div>
            ))}
          </div>
        )}
      </Chapter>

      <Chapter no="04" title="决策路径与出局">
        {map?.graph ? <StoryFlow data={map} byVerdict /> : <Skeleton className="h-60" />}
        <div className="mt-3 flex gap-6 text-xs text-t3">
          {(["compliant", "risky", "violation"] as const).map((v) => (
            <span key={v} className="flex items-center gap-2"><span aria-hidden className="h-1 w-5 rounded-full" style={{ background: VERDICT_COLOR[v] }} />{{ compliant: "合规", risky: "有风险", violation: "违规" }[v]}</span>
          ))}
          <span>线越粗走的人越多</span>
        </div>
        {!!st.gameover_reasons.length && (
          <div className="mt-6">
            <span className="mb-2 block text-xs text-t3">出局原因</span>
            <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm text-t2">
              {st.gameover_reasons.map((g, i) => <li key={i}>{pct(g.share)} · {g.reason}</li>)}
            </ul>
          </div>
        )}
      </Chapter>

      <Chapter no="05" title="风险行为分布">
        <StackBar parts={[
          { label: "合规", value: st.verdicts.compliant, color: VERDICT_COLOR.compliant },
          { label: "有风险", value: st.verdicts.risky, color: VERDICT_COLOR.risky },
          { label: "违规", value: st.verdicts.violation, color: VERDICT_COLOR.violation },
          { label: "中性", value: st.verdicts.neutral, color: VERDICT_COLOR.neutral },
        ]} />
        <p className="mt-4 text-sm text-t2">填写题：作答 {int(st.input.attempts)} 次，通过率 {pct(st.input.pass_rate)}。</p>
        {!!st.input_misses.length && (
          <ul className="m-0 mt-2 flex list-none flex-col gap-1 p-0 text-sm text-t2">
            {st.input_misses.map((m, i) => <li key={i}>「{m.point}」漏写要点「{m.missing}」 · {pct(m.share)}</li>)}
          </ul>
        )}
      </Chapter>

      <Chapter no="06" title="改进建议">
        <AiText empty={!t}>
          {t && <>
            {!!t.strengths.length && <><p className="m-0 mb-1 text-t1">做得好的地方</p><ul className="m-0 mb-3 pl-5">{t.strengths.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
            <p className="m-0 mb-1 text-t1">建议</p><ol className="m-0 pl-5">{t.actions.map((x, i) => <li key={i}>{x}</li>)}</ol>
          </>}
        </AiText>
      </Chapter>

      <section className="px-1 pt-6 text-xs leading-relaxed text-t3">
        <span className="mb-2 block text-xs font-medium text-t2">附：方法与样本</span>
        样本：{st.sample.plays} 局正式游玩（不含作者试玩和"回到分岔点"重开的局）。判定来自故事里每个选项标注的知识点和判定（合规 / 有风险 / 违规），
        填写题在玩家本机判分、只上报是否答对和命中的要点。AI 分析只接收汇总数字，不含玩家信息和原文。本报告是原型，结论仅供培训设计参考。
      </section>
    </div>
  );
}
