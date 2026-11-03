"use client";
// 创作台的 TRY 示例：分类（全部 / 留学 / 文旅 / 培训 / 品牌 / 生活）+ 换一批；悬停在下方预览开场全文；
// 点击后由父组件填入开场并带入推荐的用途和画风。示例数据在 lib/examples.ts。
import clsx from "clsx";
import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { EXAMPLE_GROUPS, mixedBatch, type Example } from "@/lib/examples";
import { PURPOSE_LABEL } from "@/lib/settings";

const ALL = "全部";
const HINT = "点一个示例：开场填进输入框，并带入推荐的用途和画风（可以再改）";

export function ExamplePicker({ onPick }: { onPick: (x: Example) => void }) {
  const [cat, setCat] = useState(ALL);
  const [page, setPage] = useState(0);
  const [preview, setPreview] = useState<string | null>(null);
  const [picked, setPicked] = useState<Example | null>(null);

  const items = cat === ALL
    ? mixedBatch(page).map(({ group, example }) => ({ tag: `${group} · ${example.label}`, example }))
    : (EXAMPLE_GROUPS.find((g) => g.name === cat)?.items ?? []).map((example) => ({ tag: example.label, example }));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-5">
        <span className="font-mono text-[11px] text-t3" style={{ letterSpacing: "0.16em" }}>TRY</span>
        <div role="tablist" aria-label="示例分类" className="flex items-center gap-4">
          {[ALL, ...EXAMPLE_GROUPS.map((g) => g.name)].map((name) => (
            <button key={name} type="button" role="tab" aria-selected={cat === name} onClick={() => { setCat(name); setPage(0); }}
              className={clsx("relative pb-1 text-xs transition-colors duration-fast", cat === name ? "text-t1" : "text-t3 hover:text-t1")}
              style={{ letterSpacing: "0.14em" }}>
              {name}
              <span aria-hidden className={clsx("absolute inset-x-0 bottom-0 h-px bg-gold transition-opacity duration-mid", cat === name ? "opacity-100" : "opacity-0")} />
            </button>
          ))}
        </div>
        {cat === ALL && (
          <button type="button" onClick={() => setPage((p) => p + 1)}
            className="ml-auto flex items-center gap-1.5 text-xs text-goldtext transition-opacity hover:opacity-80" style={{ letterSpacing: "0.12em" }}>
            <RefreshCw size={12} strokeWidth={1.6} />换一批
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2.5" onMouseLeave={() => setPreview(null)}>
        {items.map(({ tag, example }) => (
          <button key={tag} type="button" title={example.idea}
            onMouseEnter={() => setPreview(example.idea)} onFocus={() => setPreview(example.idea)} onBlur={() => setPreview(null)}
            onClick={() => { setPicked(example); onPick(example); }}
            className={clsx("btn-line h-[34px] px-3.5 text-[13px]", picked === example && "!border-gold !text-t1")} style={{ fontWeight: 400 }}>
            {tag}
          </button>
        ))}
      </div>
      <p aria-live="polite" className="min-h-[18px] text-xs leading-5 text-t3">
        {preview ? `预览：${preview}` : picked ? (
          <>已带入：用途 <span className="text-goldtext">{PURPOSE_LABEL[picked.purpose]}</span> · 画风 <span className="text-goldtext">{picked.art_style}</span>（高级设置里可以改）</>
        ) : HINT}
      </p>
    </div>
  );
}
