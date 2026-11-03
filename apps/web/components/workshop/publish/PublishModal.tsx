"use client";
// 发布弹窗（界面设计 6.5，宽 760）：左边从场景图里选封面，右边标题、简介、可见性和发布前检查；全部通过才能发布
// 发布时整块盖上进度层：转圈 + 进度条 + 当前步骤（同步标题 → 内容复核 → 保存版本快照 → 生成分享链接）
import { useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Check, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { LoadingRing, Skeleton } from "@/components/ui/Decor";
import { Field, Input, TextArea } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Overlay";
import { friendly, publish, stories } from "@/lib/api";
import { layout } from "@/lib/graph/layout";
import { refreshStoryLists } from "@/lib/queries";
import { useStudio } from "@/lib/store/studio";
import type { PublishCheck, VersionOut } from "@/lib/types";
import { LIMITS } from "@inplay/story-schema";

const GROUPS: { key: string; label: string; codes: (c: string) => boolean }[] = [
  { key: "structure", label: "结构规则", codes: (c) => !["empty_content", "missing_image", "image_dirty"].includes(c) },
  { key: "content", label: "每个节点都有内容", codes: (c) => c === "empty_content" },
  { key: "image", label: "每个节点都有画面", codes: (c) => c === "missing_image" },
  { key: "dirty", label: "没有待重绘的节点", codes: (c) => c === "image_dirty" },
];

const STEPS = ["同步标题和简介", "内容安全复核", "保存版本快照", "生成分享链接"];

/** 发布进度层：step 0–3 是正在做的步骤，4 = 完成 */
function PublishProgress({ step }: { step: number }) {
  const done = step >= STEPS.length;
  const pct = done ? 100 : Math.round(((step + 0.5) / STEPS.length) * 100);
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-6 bg-[rgba(var(--scrim-rgb),0.9)] backdrop-blur-[6px] fade-in"
      role="status" aria-live="polite">
      {done
        ? <span className="flex h-14 w-14 items-center justify-center rounded-full border border-moss text-moss"><Check size={26} strokeWidth={1.5} /></span>
        : <LoadingRing size={56} />}
      <div className="flex flex-col items-center gap-2">
        <span className="kicker">{done ? "PUBLISHED" : "PUBLISHING"}</span>
        <span className="font-serif text-xl text-t1" style={{ fontWeight: 900, letterSpacing: "0.08em" }}>{done ? "发布成功" : "正在发布…"}</span>
      </div>
      <div className="w-[420px]">
        <div className="relative h-[3px] overflow-hidden bg-line2">
          <div className="absolute inset-y-0 left-0 bg-gold transition-[width] duration-700 ease-out" style={{ width: `${pct}%`, boxShadow: "0 0 10px var(--gold)" }} />
          {!done && <div className="publish-sheen absolute inset-y-0 w-24" />}
        </div>
        <ol className="m-0 mt-4 grid list-none grid-cols-4 gap-2 p-0">
          {STEPS.map((t, i) => (
            <li key={t} className={clsx("flex items-center gap-1.5 text-xs", i < step ? "text-t2" : i === step ? "text-goldtext" : "text-t4")}>
              {i < step ? <Check size={12} strokeWidth={2} className="shrink-0 text-moss" /> : <span className="w-3 shrink-0 text-center font-mono">{i + 1}</span>}
              {t}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

export function PublishModal({ open, onClose, onPublished }: { open: boolean; onClose: () => void; onPublished: (v: VersionOut) => void }) {
  const s = useStudio();
  const qc = useQueryClient();
  const nodes = useMemo(() => Object.values(s.nodes), [s.nodes]);
  const withImage = nodes.filter((n) => n.image_url);
  const [cover, setCover] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [logline, setLogline] = useState("");
  const [vis, setVis] = useState<"public" | "unlisted">("public");
  const [check, setCheck] = useState<PublishCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(s.brief?.title ?? s.detail?.story.title ?? "");
    setLogline(s.brief?.logline ?? "");
    setVis(s.detail?.visibility === "unlisted" ? "unlisted" : "public");
    setErr(null);
    const start = nodes.find((n) => n.is_start && n.image_url);
    setCover((c) => (c && s.nodes[c]?.image_url ? c : start?.id ?? withImage[0]?.id ?? null));
    setChecking(true);
    publish.check(s.storyId!, s.revision).then(setCheck).catch((e) => setErr(friendly(e))).finally(() => setChecking(false));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const issuesOf = (g: (typeof GROUPS)[number]) => (check?.issues ?? []).filter((i) => i.severity === "error" && g.codes(i.code));
  const ok = !!check?.ok && !!cover && title.trim().length > 0;

  async function go() {
    if (!ok || !cover) return;
    setBusy(true);
    setErr(null);
    setStep(0);
    // 发布接口是一次请求：服务端依次复核内容、保存快照、生成链接；这里按大致耗时推进步骤，返回后直接跳到完成
    const timers: ReturnType<typeof setTimeout>[] = [];
    try {
      // 标题和简介改了会同步回设定
      if (title.trim() !== (s.brief?.title ?? "") || logline.trim() !== (s.brief?.logline ?? ""))
        await stories.patch(s.storyId!, { title: title.trim(), logline: logline.trim() });
      setStep(1);
      timers.push(setTimeout(() => setStep((x) => (x !== null && x < 2 ? 2 : x)), 1200));
      timers.push(setTimeout(() => setStep((x) => (x !== null && x < 3 ? 3 : x)), 2600));
      const pos = layout(nodes, Object.values(s.edges));
      const v = await publish.publish(s.storyId!, {
        revision: s.revision, cover_node_id: cover, title: title.trim(), logline: logline.trim(), visibility: vis,
        positions: nodes.map((n) => ({ node_id: n.id, x: Math.round(pos[n.id].x), y: Math.round(pos[n.id].y) })),
      });
      timers.forEach(clearTimeout);
      setStep(STEPS.length);
      await Promise.all([s.refresh(), refreshStoryLists(qc)]);
      await new Promise((r) => setTimeout(r, 700)); // 让"发布成功"停留一下
      onPublished(v);
    } catch (e) {
      setErr(friendly(e));
      if ((e as any)?.code === "revision_conflict") await s.refresh();
    } finally {
      timers.forEach(clearTimeout);
      setBusy(false);
      setStep(null);
    }
  }

  const coverNode = cover ? s.nodes[cover] : null;
  return (
    <Modal open={open} onClose={busy ? () => undefined : onClose} title={s.detail?.current_version ? "发布新版本" : "发布"} width={760}
      footer={
        <>
          {err && <span className="mr-auto self-center text-sm text-ember">{err}</span>}
          <Button onClick={onClose} disabled={busy}>再想想</Button>
          <Button variant="primary" busy={busy} disabled={!ok} onClick={go}>发布</Button>
        </>
      }>
      <div className="relative grid grid-cols-[1fr_300px] gap-8">
        {step !== null && <PublishProgress step={step} />}
        <div>
          <span className="tag mb-3 block">封面</span>
          <div className="relative aspect-[2/3] max-h-[340px] overflow-hidden border border-line bg-bg2">
            {coverNode?.image_url
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={coverNode.image_url} alt="" className="h-full w-full object-cover" />
              : <div className="flex h-full items-center justify-center text-sm text-t3">还没有可用的场景图</div>}
            <div className="absolute inset-x-0 bottom-0 h-1/2 fade-bottom" />
            <p className="absolute inset-x-0 bottom-0 p-4 font-serif text-lg text-t1">{title}</p>
          </div>
          <div className="mt-3 grid max-h-[132px] grid-cols-6 gap-2 overflow-y-auto pr-1">
            {withImage.map((n) => (
              <button key={n.id} title={n.title} onClick={() => setCover(n.id)}
                className={clsx("relative aspect-[2/3] overflow-hidden border transition-colors", cover === n.id ? "border-gold" : "border-line hover:border-t3")}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={n.image_url!} alt="" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-6">
          <Field label="标题"><Input value={title} maxLength={LIMITS.TITLE_MAX} onChange={(e) => setTitle(e.target.value)} className="font-serif text-lg" /></Field>
          <Field label="一句话简介"><TextArea value={logline} maxLength={LIMITS.LOGLINE_MAX} onChange={(e) => setLogline(e.target.value)} /></Field>
          <div>
            <span className="tag mb-3 block">可见性</span>
            {([["public", "公开到社区"], ["unlisted", "不公开（只能通过链接进入）"]] as const).map(([v, label]) => (
              <label key={v} className="mb-2 flex cursor-pointer items-center gap-3 text-sm text-t2">
                <input type="radio" name="vis" checked={vis === v} onChange={() => setVis(v)} className="accent-[var(--gold)]" />
                {label}
              </label>
            ))}
          </div>
          <div>
            <span className="tag mb-3 block">发布前检查</span>
            {checking && <div className="space-y-2">{GROUPS.map((g) => <Skeleton key={g.key} className="h-5" />)}<Skeleton className="h-5" /></div>}
            {!checking && check && (
              <ul className="space-y-2 text-sm">
                {GROUPS.map((g) => {
                  const is = issuesOf(g);
                  return (
                    <li key={g.key}>
                      <span className={clsx("flex items-center gap-2", is.length ? "text-ember" : "text-t2")}>
                        {is.length ? <X size={14} strokeWidth={1.5} /> : <Check size={14} strokeWidth={1.5} className="text-moss" />}
                        {g.label}{is.length ? ` · ${is.length} 处` : ""}
                      </span>
                      {is.slice(0, 3).map((i, k) => <p key={k} className="ml-6 text-xs text-t3">{i.message}</p>)}
                    </li>
                  );
                })}
                <li>
                  <span className={clsx("flex items-center gap-2", check.moderation.ok ? "text-t2" : "text-ember")}>
                    {check.moderation.ok ? <Check size={14} strokeWidth={1.5} className="text-moss" /> : <X size={14} strokeWidth={1.5} />}
                    内容安全
                  </span>
                  {check.moderation.reasons.map((r, k) => <p key={k} className="ml-6 text-xs text-t3">{r}</p>)}
                </li>
                {!cover && <li className="text-xs text-ember">请选择一张封面</li>}
              </ul>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
