"use client";
// 节点抽屉里的知识库部分（ToB 技术设计第 11 节）：知识点、引文出处、选项判定（可改、可锁定）、填写题规则、出局原因。
// 普通故事（没有知识库字段）什么都不显示。作者改过的判定和填写题会锁定，重新生成时保留。
import clsx from "clsx";
import { useQuery } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { CommitInput } from "@/components/ui/Field";
import { Dropdown } from "@/components/ui/Misc";
import { SourceDialog } from "@/components/knowledge/KnowledgeHome";
import { VERDICT } from "@/components/player/Knowledge";
import { friendly, kb } from "@/lib/api";
import { useStudio } from "@/lib/store/studio";
import type { Assessment, Citation, GraphEdge, GraphNode, Interaction, Verdict } from "@/lib/types";

const VERDICTS: { value: Verdict; label: string }[] = [
  { value: "compliant", label: "合规" }, { value: "risky", label: "有风险" }, { value: "violation", label: "违规" }, { value: "neutral", label: "中性" }];

export function hasKnowledge(node: GraphNode, edges: GraphEdge[]): boolean {
  return !!(node.point_ids?.length || node.citations?.length || node.interaction || node.is_gameover || edges.some((e) => e.assessment || e.condition));
}

export function usePointTitles(storyId: string | null) {
  const q = useQuery({ queryKey: ["story-kb", storyId], queryFn: () => kb.story(storyId!), enabled: !!storyId, staleTime: 60_000 });
  const map: Record<string, string> = {};
  for (const it of q.data?.items ?? []) for (const p of it.points ?? []) map[p.id] = p.title;
  return map;
}

function applyEdge(edge: GraphEdge, revision: number) {
  const st = useStudio.getState();
  useStudio.setState({ edges: { ...st.edges, [edge.id]: edge }, revision: Math.max(st.revision, revision) });
}
function applyNode(node: GraphNode, revision: number) {
  const st = useStudio.getState();
  useStudio.setState({ nodes: { ...st.nodes, [node.id]: { ...node, pos: st.nodes[node.id]?.pos ?? node.pos } }, revision: Math.max(st.revision, revision) });
}

export function KnowledgeSection({ node, readOnly }: { node: GraphNode; readOnly: boolean }) {
  const s = useStudio();
  const titles = usePointTitles(s.storyId);
  const [source, setSource] = useState<{ id: string; quote?: string } | null>(null);
  const out = Object.values(s.edges).filter((e) => e.from_node === node.id).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  if (!hasKnowledge(node, out)) return null;
  const cites = (node.citations ?? []) as unknown as Citation[];
  const endCite = node.ending_citation as unknown as Citation | null;

  return (
    <div className="space-y-5 border-l border-gold pl-4">
      <span className="kicker block">KNOWLEDGE · 知识点与出处</span>
      {!!node.point_ids?.length && (
        <div className="flex flex-wrap gap-1.5">
          {node.point_ids.map((p) => <span key={p} className="border border-gold px-2 py-0.5 text-[11px] text-goldtext">{titles[p] ?? "知识点"}</span>)}
        </div>
      )}
      {node.is_gameover && (
        <div className="space-y-1">
          <span className="tag block text-bad">出局原因</span>
          <p className="m-0 text-sm text-t1">{node.ending_reason || "（场景写好后生成）"}</p>
          {endCite && <CiteRow c={endCite} onOpen={setSource} />}
        </div>
      )}
      {cites.length > 0 && (
        <div className="space-y-1.5">
          <span className="tag block">引用的原文</span>
          {cites.map((c, i) => <CiteRow key={i} c={c} onOpen={setSource} />)}
        </div>
      )}
      {node.interaction && <InteractionEditor node={node} readOnly={readOnly} />}
      {out.some((e) => e.assessment || e.condition) && (
        <div className="space-y-3">
          <span className="tag block">选项判定</span>
          {out.map((e) => <AssessmentRow key={e.id} e={e} readOnly={readOnly} titles={titles} onOpen={setSource} />)}
        </div>
      )}
      <SourceDialog chunkId={source?.id ?? null} quote={source?.quote} onClose={() => setSource(null)} />
    </div>
  );
}

function CiteRow({ c, onOpen }: { c: Citation; onOpen: (x: { id: string; quote?: string }) => void }) {
  return (
    <button type="button" onClick={() => onOpen({ id: c.chunk_id, quote: c.quote })}
      className="block w-full text-left text-[13px] leading-relaxed text-t2 hover:text-goldtext">「{c.quote}」<span className="ml-1 font-mono text-[10px] text-t3">原文</span></button>
  );
}

function AssessmentRow({ e, readOnly, titles, onOpen }: { e: GraphEdge; readOnly: boolean; titles: Record<string, string>; onOpen: (x: { id: string; quote?: string }) => void }) {
  const s = useStudio();
  const a = e.assessment as unknown as Assessment | null;
  const q = e.quote_ref as unknown as Citation | null;
  const save = async (verdict: Verdict, rationale?: string) => {
    try { const r = await kb.assessment(e.id, { verdict, rationale, lock: true }); applyEdge(r.edge, r.revision); s.say("已修改判定并锁定，重新生成时会保留"); }
    catch (err) { s.say(friendly(err), "warn"); }
  };
  const v = a?.verdict ?? (e.condition === "pass" ? "compliant" : e.condition === "fail" ? "violation" : null);
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-sm text-t1">{e.label}</span>
        {e.condition && <span className="font-mono text-[10px] text-t3">{e.condition === "pass" ? "答对走这里" : "答错走这里"}</span>}
        {a?.locked_by_author && <Lock size={11} className="text-goldtext" aria-label="作者已锁定" />}
        {readOnly || !v ? (v && <span className={clsx("text-[11px]", VERDICT[v]?.txt)}>{VERDICT[v]?.zh}</span>) : (
          <Dropdown ariaLabel="判定" value={v} options={VERDICTS} onChange={(x) => void save(x as Verdict, a?.rationale)} className={clsx("h-7 min-w-[86px] text-xs", VERDICT[v]?.txt)} />
        )}
      </div>
      {a && (
        <CommitInput value={a.rationale ?? ""} maxLength={200} disabled={readOnly || !v} placeholder="判定理由" className="!h-7 !text-[12px] text-t2"
          onCommit={(r) => v && void save(v as Verdict, r)} />
      )}
      <div className="flex flex-wrap gap-3">
        {a?.point_id && <span className="text-[11px] text-t3">考查：{titles[a.point_id] ?? "知识点"}</span>}
        {a?.chunk_id && <button type="button" onClick={() => onOpen({ id: a.chunk_id! })} className="text-[11px] text-t3 hover:text-goldtext">依据原文</button>}
        {q && <button type="button" onClick={() => onOpen({ id: q.chunk_id, quote: q.quote })} className="text-[11px] text-goldtext">原话选项：「{q.quote}」</button>}
      </div>
    </div>
  );
}

function InteractionEditor({ node, readOnly }: { node: GraphNode; readOnly: boolean }) {
  const s = useStudio();
  const it = node.interaction as unknown as Interaction;
  const rule = it.answer_rule ?? { match: "keywords", must_include: [], must_not: [], exact: null };
  const [prompt, setPrompt] = useState(it.prompt);
  const [groups, setGroups] = useState((rule.must_include ?? []).map((g) => g.join(" / ")).join("\n"));
  const [mustNot, setMustNot] = useState((rule.must_not ?? []).join(" / "));
  const [exact, setExact] = useState(rule.exact ?? "");
  const [match, setMatch] = useState<"keywords" | "exact">(rule.match ?? "keywords");
  const [busy, setBusy] = useState(false);
  const split = (t: string) => t.split(/[/／,，、]/).map((x) => x.trim()).filter(Boolean);
  const save = async (value: Interaction | null) => {
    setBusy(true);
    try { const r = await kb.interaction(node.id, value, true); applyNode(r.node, r.revision); s.say(value ? "已保存填写题规则并锁定" : "已改回普通选项"); }
    catch (e) { s.say(friendly(e), "warn"); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span className="tag">填写题</span>
        {it.locked_by_author && <Lock size={11} className="text-goldtext" aria-label="作者已锁定" />}
      </div>
      <label className="block text-[11px] text-t3">题干
        <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} disabled={readOnly} rows={2} maxLength={200}
          className="underline-input mt-1 w-full resize-none py-1 text-[13px] text-t1" />
      </label>
      <div className="flex items-center gap-2 text-[11px] text-t3">
        判分方式
        <Dropdown ariaLabel="判分方式" value={match} options={[{ value: "keywords", label: "要点关键词" }, { value: "exact", label: "精确答案" }]}
          onChange={(v) => setMatch(v as "keywords" | "exact")} className="h-7 min-w-[110px] text-xs" />
      </div>
      {match === "keywords" ? (
        <>
          <label className="block text-[11px] text-t3">必须写到的要点（每行一组，同义词用 / 分隔；每组命中一个即可）
            <textarea value={groups} onChange={(e) => setGroups(e.target.value)} disabled={readOnly} rows={3}
              className="underline-input mt-1 w-full resize-none py-1 text-[13px] text-t1" placeholder={"申报 / 登记\n婉拒 / 退回 / 交给合规"} />
          </label>
          <label className="block text-[11px] text-t3">出现就判错的说法（用 / 分隔）
            <input value={mustNot} onChange={(e) => setMustNot(e.target.value)} disabled={readOnly} className="underline-input mt-1 h-8 w-full text-[13px] text-t1" placeholder="先收下 / 之后再说" />
          </label>
        </>
      ) : (
        <label className="block text-[11px] text-t3">标准答案
          <input value={exact} onChange={(e) => setExact(e.target.value)} disabled={readOnly} className="underline-input mt-1 h-8 w-full text-[13px] text-t1" />
        </label>
      )}
      {!readOnly && (
        <div className="flex gap-2 pt-1">
          <Button size="sm" variant="primary" busy={busy} onClick={() => void save({ kind: "input", prompt: prompt.trim(), answer_rule: {
            match, must_include: groups.split("\n").map(split).filter((g) => g.length), must_not: split(mustNot), exact: exact.trim() || null } })}>保存规则</Button>
          <Button size="sm" variant="text" disabled={busy} onClick={() => void save(null)}>改回普通选项</Button>
        </div>
      )}
    </div>
  );
}
