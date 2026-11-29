"use client";
// 节点抽屉（界面设计 6.3、6.4）：标题、场景描述、出场角色、对白（说话人只能选已锁定的角色或旁白）、选项列表；
// "续写这一段"、"从这里试玩"、"删除节点"；画面步骤里显示大图和"重绘"
import clsx from "clsx";
import { Plus, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Button, IconButton } from "@/components/ui/Button";
import { ArtPlaceholder } from "@/components/ui/Decor";
import { CommitInput, Field } from "@/components/ui/Field";
import { Dropdown } from "@/components/ui/Misc";
import { ConfirmDialog, Drawer } from "@/components/ui/Overlay";
import { friendly, graph as graphApi, render } from "@/lib/api";
import { ENDING_LABEL } from "@/lib/format";
import { useStudio } from "@/lib/store/studio";
import type { GraphNode } from "@/lib/types";
import { LIMITS } from "@inplay/story-schema";
import { nodeTags } from "../map/StoryMap";
import { remember } from "../ApiChoice";
import { useJobEta } from "../WaitingStage";
import { KnowledgeSection } from "./KnowledgeSection";

const NARRATOR = "__narrator__";
const LOCK_HINT = "故事线成形后就可以编辑";

function Choices({ node, readOnly }: { node: GraphNode; readOnly: boolean }) {
  const s = useStudio();
  const out = Object.values(s.edges).filter((e) => e.from_node === node.id).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const others = Object.values(s.nodes).filter((n) => n.id !== node.id).sort((a, b) => a.title.localeCompare(b.title, "zh"));
  const opts = others.map((n) => ({ value: n.id, label: n.title }));
  const [adding, setAdding] = useState<string>("__none__");
  const bad = !node.is_ending && (out.length < LIMITS.OUT_DEGREE_MIN || out.length > LIMITS.OUT_DEGREE_MAX);
  if (node.is_ending)
    return <p className="text-sm text-t3">结局节点没有选项。{out.length > 0 && <span className="text-ember"> 这个结局还有 {out.length} 个出去的选项，需要删除。</span>}</p>;
  return (
    <div className="space-y-4">
      {out.map((e, i) => (
        <div key={e.id} className="flex items-end gap-3">
          <span className="num w-4 pb-2 text-sm text-goldtext">{i + 1}</span>
          <div className="min-w-0 flex-1">
            <CommitInput value={e.label} maxLength={LIMITS.CHOICE_LABEL_MAX} disabled={readOnly} placeholder="选项文字"
              onCommit={(v) => v.trim() && s.updateEdge(e.id, { label: v.trim() })} />
            <div className="mt-1 flex items-center gap-2 text-xs text-t3">
              <span>通往</span>
              {readOnly ? <span className="text-t2">{s.nodes[e.to_node]?.title}</span> : (
                <Dropdown ariaLabel="选项指向" value={e.to_node} options={opts} onChange={(v) => s.updateEdge(e.id, { to_node: v })} className="h-7 min-w-[140px] text-xs" />
              )}
            </div>
          </div>
          {!readOnly && <IconButton label="删除选项" onClick={() => s.deleteEdge(e.id)}><X size={15} strokeWidth={1.5} /></IconButton>}
        </div>
      ))}
      {!readOnly && out.length < LIMITS.OUT_DEGREE_MAX && (
        <div className="flex items-center gap-3 pt-1">
          <Dropdown ariaLabel="新选项指向" value={adding} onChange={setAdding} options={[{ value: "__none__", label: "新增选项，通往……" }, ...opts]} className="min-w-[200px] text-xs" />
          <Button size="sm" disabled={adding === "__none__"} onClick={async () => { await s.addEdge(node.id, adding, "新的选择"); setAdding("__none__"); }}>
            <Plus size={14} strokeWidth={1.5} />添加
          </Button>
        </div>
      )}
      <p className={clsx("text-xs", bad ? "text-ember" : "text-t3")}>
        {bad ? `选项需要 ${LIMITS.OUT_DEGREE_MIN}–${LIMITS.OUT_DEGREE_MAX} 个，现在是 ${out.length} 个` : `${out.length} 个选项`}
        {!readOnly && " · 也可以从节点右侧的连接点拖到另一个节点"}
      </p>
    </div>
  );
}

export function NodeDrawer({ visual, onPreview }: { visual: boolean; onPreview: (id: string) => void }) {
  const s = useStudio();
  const sel = s.selection;
  const node = sel?.kind === "node" ? s.nodes[sel.id] : undefined;
  const [del, setDel] = useState(false);
  const generating = s.isGenerating();
  const jobs = Object.values(s.activeJobs);
  const filling = !!node && (jobs.some((j) => j.system === "fill_node" && j.target_id === node.id) || node.content_status === "writing");
  const rendering = !!node && (jobs.some((j) => j.system === "render_node" && j.target_id === node.id) || node.image_status === "rendering");
  const readOnly = generating || filling;
  const fillEta = useJobEta(["fill_node"], node?.id);
  const renderEta = useJobEta(["render_node"], node?.id);
  const chars = Object.values(s.characters);
  const tags = useMemo(() => nodeTags(Object.values(s.nodes)), [s.nodes]);
  const err = node ? s.errors.filter((e) => e.target === node.id).at(-1) : undefined;
  if (!node) return null;

  const upd = (patch: Record<string, unknown>) => s.updateNode(node.id, patch as any);
  const lines = node.lines ?? [];
  const setLines = (ls: typeof lines) => upd({ lines: ls });

  async function job(fn: () => Promise<any>) {
    try {
      s.watchJob(await fn());
    } catch (e) {
      s.say(friendly(e), "warn");
    }
  }

  return (
    <>
      <Drawer open onClose={() => s.select(null)} title={node.title}
        footer={
          <>
            <span title={generating ? LOCK_HINT : undefined}>
              <Button size="sm" variant="primary" busy={filling} disabled={generating} onClick={() => job(async () => { await remember(s.storyId!, s.detail?.settings, "storyline"); return graphApi.fill(node.id); })}>
                {filling ? `正在落笔${fillEta ? ` · ${fillEta}` : ""}` : "续写这一段"}
              </Button>
            </span>
            <Button size="sm" onClick={() => onPreview(node.id)}>从这里试玩</Button>
            <span title={generating ? LOCK_HINT : undefined} className="ml-auto">
              <Button size="sm" variant="danger" disabled={readOnly} onClick={() => setDel(true)}><Trash2 size={14} strokeWidth={1.5} />删除节点</Button>
            </span>
          </>
        }>
        <div className="space-y-8">
          <div className="flex items-center gap-3">
            <span className="tag">{tags[node.id]}</span>
            {node.is_start && <span className="rounded-full bg-sunk px-2 text-[11px] font-medium text-t1">起点</span>}
            {node.is_ending && <span className="rounded-full bg-sunk px-2 text-[11px] text-t2">结局 · {ENDING_LABEL[node.ending_type ?? "neutral"]}</span>}
            {node.is_gameover && <span className="border border-ember px-1.5 text-[11px] text-bad">出局</span>}
            {node.interaction && <span className="rounded-full bg-sunk px-2 text-[11px] text-t2">填写题</span>}
            {generating && <span className="ml-auto text-xs text-t3">{LOCK_HINT}</span>}
          </div>

          {visual && (
            <div>
              <div className="relative aspect-video overflow-hidden rounded-2xl">
                {node.image_url && !rendering
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={node.image_url} alt={node.title} className="h-full w-full object-cover fade-in" />
                  : <ArtPlaceholder palette={s.brief?.art_style?.palette} seed={node.id} className="h-full w-full" shimmer={rendering || !node.image_url} />}
                {(node.image_status === "dirty" || node.image_status === "none") && !rendering && (
                  <span className="absolute left-3 top-3 rounded-full bg-[rgba(255,255,255,0.85)] px-2 text-[10px] font-medium text-[#141b2d]">待重绘</span>
                )}
                {rendering && <span className="absolute bottom-3 left-3 text-xs text-t2">画面正在显影{renderEta && ` · ${renderEta}`}</span>}
              </div>
              <div className="mt-3 flex items-center justify-between">
                <span className={clsx("text-xs", node.image_status === "failed" ? "text-ember" : "text-t3")}>
                  {node.image_status === "failed" ? "这一张没能画成，再试一次" : node.visual_brief?.composition ?? ""}
                </span>
                <Button size="sm" busy={rendering} disabled={generating} onClick={() => job(async () => { await remember(s.storyId!, s.detail?.settings, "visual"); return render.node(node.id); })}>重绘</Button>
              </div>
            </div>
          )}

          {err && <p className="border-l border-ember pl-3 text-sm text-ember">{err.message || "这一段没能写成，再试一次"}</p>}

          <Field label="标题">
            <CommitInput value={node.title} maxLength={LIMITS.NODE_TITLE_MAX} disabled={readOnly} onCommit={(v) => v.trim() && upd({ title: v.trim() })} className="font-serif text-lg" />
          </Field>

          <Field label="场景描述" hint={filling ? "这一段正在落笔" : node.summary && !node.narration ? `梗概：${node.summary}` : undefined}>
            <CommitInput multiline value={node.narration ?? ""} maxLength={LIMITS.NARRATION_MAX} disabled={readOnly}
              placeholder="这里发生了什么？" onCommit={(v) => upd({ narration: v })} className={clsx(filling && "shimmer")} />
          </Field>

          <div>
            <span className="mb-2.5 block text-[13px] font-medium text-t1">出场角色</span>
            <div className="flex flex-wrap gap-2">
              {chars.map((c) => {
                const on = (node.character_ids ?? []).includes(c.id!);
                return (
                  <button key={c.id} disabled={readOnly}
                    onClick={() => upd({ character_ids: on ? (node.character_ids ?? []).filter((x) => x !== c.id) : [...(node.character_ids ?? []), c.id] })}
                    className={clsx("flex h-8 items-center gap-2 rounded-full border pl-1 pr-3 text-[13px] transition-colors duration-fast disabled:opacity-60",
                      on ? "border-gold bg-gold text-[var(--btn-ink)]" : "border-line bg-chip text-t2 hover:text-t1")}>
                    {c.avatar_url
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={c.avatar_url} alt="" className="h-6 w-6 rounded-full object-cover" />
                      : null}
                    {c.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="mb-2.5 block text-[13px] font-medium text-t1">对白</span>
            <div className="space-y-4">
              {lines.map((l, i) => (
                <div key={i} className="flex items-start gap-3">
                  <Dropdown ariaLabel="说话人" value={l.speaker ?? NARRATOR}
                    options={[{ value: NARRATOR, label: "旁白" }, ...chars.map((c) => ({ value: c.id!, label: c.name })),
                      // 说话人不是已锁定的角色（例如角色被删）：仍然显示出来，方便改成正确的人
                      ...(l.speaker && !chars.some((c) => c.id === l.speaker) ? [{ value: l.speaker, label: "未知角色" }] : [])]}
                    onChange={(v) => setLines(lines.map((x, k) => (k === i ? { ...x, speaker: v === NARRATOR ? null : v } : x)))}
                    className="w-[92px] min-w-[92px] shrink-0 text-xs" />
                  <div className="min-w-0 flex-1">
                    <CommitInput multiline value={l.text} maxLength={LIMITS.LINE_TEXT_MAX} disabled={readOnly}
                      onCommit={(v) => setLines(lines.map((x, k) => (k === i ? { ...x, text: v } : x)).filter((x) => x.text.trim()))} />
                  </div>
                  {!readOnly && <IconButton label="删除这句" onClick={() => setLines(lines.filter((_, k) => k !== i))}><X size={14} strokeWidth={1.5} /></IconButton>}
                </div>
              ))}
              {!readOnly && lines.length < LIMITS.LINES_PER_NODE_MAX && (
                <Button size="sm" variant="text" onClick={() => setLines([...lines, { speaker: chars[0]?.id ?? null, text: "……" }])}>
                  <Plus size={14} strokeWidth={1.5} />加一句对白
                </Button>
              )}
            </div>
          </div>

          <KnowledgeSection node={node} readOnly={readOnly} />

          <div>
            <span className="mb-2.5 block text-[13px] font-medium text-t1">选项</span>
            <Choices node={node} readOnly={readOnly} />
          </div>

          <div className="space-y-3 border-t border-line pt-6">
            <label className="flex items-center gap-3 text-sm text-t2">
              <input type="checkbox" disabled={readOnly || node.is_start} checked={!!node.is_start} onChange={() => upd({ is_start: true })} className="accent-[var(--gold)]" />
              设为起点{node.is_start && <span className="text-xs text-t3">（起点只能有一个）</span>}
            </label>
            <label className="flex items-center gap-3 text-sm text-t2">
              <input type="checkbox" disabled={readOnly} checked={!!node.is_ending}
                onChange={() => upd(node.is_ending ? { is_ending: false } : { is_ending: true, ending_type: node.ending_type ?? "neutral" })} className="accent-[var(--gold)]" />
              这是一个结局
            </label>
            {node.is_ending && (
              <div className="flex items-center gap-3 pl-7 text-sm text-t2">
                <span>结局类型</span>
                <Dropdown ariaLabel="结局类型" value={(node.ending_type ?? "neutral") as string}
                  options={[{ value: "good", label: "好" }, { value: "neutral", label: "中性" }, { value: "bad", label: "坏" }]}
                  onChange={(v) => upd({ ending_type: v })} />
              </div>
            )}
          </div>
        </div>
      </Drawer>
      <ConfirmDialog open={del} onClose={() => setDel(false)} title={`删除「${node.title}」？`} message="相连的选项会一起删除。可以用 Ctrl + Z 撤销。"
        confirmText="删除" danger onConfirm={() => { setDel(false); void s.deleteNode(node.id); }} />
    </>
  );
}

export function EdgeDrawer() {
  const s = useStudio();
  const sel = s.selection;
  const e = sel?.kind === "edge" ? s.edges[sel.id] : undefined;
  if (!e) return null;
  const readOnly = s.isGenerating();
  const opts = Object.values(s.nodes).filter((n) => n.id !== e.from_node).map((n) => ({ value: n.id, label: n.title }));
  return (
    <Drawer open onClose={() => s.select(null)} title="选项"
      footer={!readOnly ? <Button size="sm" variant="danger" onClick={() => s.deleteEdge(e.id)}><Trash2 size={14} strokeWidth={1.5} />删除选项</Button> : undefined}>
      <div className="space-y-8">
        <Field label="从"><p className="font-serif text-base text-t1">{s.nodes[e.from_node]?.title}</p></Field>
        <Field label="选项文字">
          <CommitInput value={e.label} maxLength={LIMITS.CHOICE_LABEL_MAX} disabled={readOnly} onCommit={(v) => v.trim() && s.updateEdge(e.id, { label: v.trim() })} />
        </Field>
        <Field label="通往">
          {readOnly ? <p className="text-t2">{s.nodes[e.to_node]?.title}</p>
            : <Dropdown ariaLabel="通往" value={e.to_node} options={opts} onChange={(v) => s.updateEdge(e.id, { to_node: v })} className="w-full" />}
        </Field>
      </div>
    </Drawer>
  );
}
