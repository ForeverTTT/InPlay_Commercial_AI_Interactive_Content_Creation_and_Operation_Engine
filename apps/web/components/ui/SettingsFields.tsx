"use client";
// 生成参数的表单控件：范围（最少–最多）、单个数字、分段选择；首页高级设置和角色页的故事线参数共用
import clsx from "clsx";
import { Minus, Plus } from "lucide-react";
import { ART_PRESETS, BOUNDS, DIALOGUE_LABEL, estimate, PURPOSE_LABEL, type Settings } from "@/lib/settings";

function Step({ value, min, max, onChange, label }: { value: number; min: number; max: number; onChange: (v: number) => void; label: string }) {
  return (
    <span className="inline-flex items-center border border-line2">
      <button type="button" aria-label={`${label}减一`} disabled={value <= min} onClick={() => onChange(value - 1)}
        className="flex h-8 w-7 items-center justify-center text-t3 transition-colors hover:text-t1 disabled:opacity-30"><Minus size={12} /></button>
      <span className="num w-7 text-center text-sm text-t1">{value}</span>
      <button type="button" aria-label={`${label}加一`} disabled={value >= max} onClick={() => onChange(value + 1)}
        className="flex h-8 w-7 items-center justify-center text-t3 transition-colors hover:text-t1 disabled:opacity-30"><Plus size={12} /></button>
    </span>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <span className="flex min-w-0 flex-col">
        <span className="whitespace-nowrap text-[13px] text-t2">{label}</span>
        {hint && <span className="truncate text-[11px] text-t4">{hint}</span>}
      </span>
      <span className="flex shrink-0 items-center gap-2 whitespace-nowrap text-xs text-t3">{children}</span>
    </div>
  );
}

/** 范围：最少 – 最多（两个步进器，最少不会超过最多） */
export function RangeField({ label, hint, value, bounds, unit, onChange }:
  { label: string; hint?: string; value: [number, number]; bounds: readonly [number, number]; unit: string; onChange: (v: [number, number]) => void }) {
  const [a, b] = value;
  return (
    <Row label={label} hint={hint}>
      <Step label={`${label}最少`} value={a} min={bounds[0]} max={b} onChange={(v) => onChange([v, b])} />
      <span>–</span>
      <Step label={`${label}最多`} value={b} min={a} max={bounds[1]} onChange={(v) => onChange([a, v])} />
      <span className="w-8">{unit}</span>
    </Row>
  );
}

export function NumberField({ label, hint, value, bounds, unit, onChange }:
  { label: string; hint?: string; value: number; bounds: readonly [number, number]; unit: string; onChange: (v: number) => void }) {
  return (
    <Row label={label} hint={hint}>
      <Step label={label} value={value} min={bounds[0]} max={bounds[1]} onChange={onChange} />
      <span className="w-8">{unit}</span>
    </Row>
  );
}

export function Segmented<T extends string>({ label, value, options, onChange }:
  { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <Row label={label}>
      <span role="radiogroup" aria-label={label} className="inline-flex border border-line2">
        {options.map((o, i) => (
          <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
            className={clsx("h-8 whitespace-nowrap px-3 text-xs transition-colors", i > 0 && "border-l border-line2",
              value === o.value ? "bg-bg2 text-goldtext" : "text-t3 hover:text-t1")}>
            {o.label}
          </button>
        ))}
      </span>
    </Row>
  );
}

/** 角色与风格（生成角色之前设） */
export function CastFields({ value, onChange }: { value: Settings; onChange: (v: Settings) => void }) {
  return (
    <>
      <RangeField label="角色数量" hint="包括主角" value={value.characters} bounds={BOUNDS.characters} unit="个"
        onChange={(characters) => onChange({ ...value, characters })} />
      <RangeField label="预计游玩时长" value={value.minutes} bounds={BOUNDS.minutes} unit="分钟"
        onChange={(minutes) => onChange({ ...value, minutes })} />
      <Segmented label="用途" value={value.purpose} onChange={(purpose) => onChange({ ...value, purpose })}
        options={(Object.keys(PURPOSE_LABEL) as Settings["purpose"][]).map((k) => ({ value: k, label: PURPOSE_LABEL[k] }))} />
      <div className="flex flex-col gap-2 py-2">
        <span className="flex items-baseline justify-between">
          <span className="text-[13px] text-t2">画风</span>
          <span className="text-[11px] text-t4">不填由 AI 按题材决定</span>
        </span>
        <input value={value.art_style} maxLength={120} placeholder="例如：电影感写实插画，冷暖对比光线"
          onChange={(e) => onChange({ ...value, art_style: e.target.value })}
          className="underline-input h-9 text-sm" aria-label="画风" />
        <span className="flex flex-wrap gap-1.5">
          {ART_PRESETS.map((p) => (
            <button key={p} type="button" onClick={() => onChange({ ...value, art_style: value.art_style === p ? "" : p })}
              className={clsx("btn-line h-7 px-2.5 text-xs", value.art_style === p && "!border-gold !text-goldtext")} style={{ fontWeight: 400 }}>{p}</button>
          ))}
        </span>
      </div>
    </>
  );
}

/** 故事规模（生成故事线之前设） */
export function StoryFields({ value, onChange }: { value: Settings; onChange: (v: Settings) => void }) {
  return (
    <>
      <NumberField label="幕数" value={value.acts} bounds={BOUNDS.acts} unit="幕" onChange={(acts) => onChange({ ...value, acts })} />
      <RangeField label="场景总数" hint="包括结局；每个场景一张图" value={value.scenes} bounds={BOUNDS.scenes} unit="个"
        onChange={(scenes) => onChange({ ...value, scenes })} />
      <RangeField label="结局数" value={value.endings} bounds={BOUNDS.endings} unit="个" onChange={(endings) => onChange({ ...value, endings })} />
      <RangeField label="每个场景的选项" value={value.choices} bounds={BOUNDS.choices} unit="个" onChange={(choices) => onChange({ ...value, choices })} />
      <RangeField label="最长路线" hint="从开头到结局做几次选择" value={value.depth} bounds={BOUNDS.depth} unit="步"
        onChange={(depth) => onChange({ ...value, depth })} />
      <Segmented label="对白长度" value={value.dialogue} onChange={(dialogue) => onChange({ ...value, dialogue })}
        options={(Object.keys(DIALOGUE_LABEL) as Settings["dialogue"][]).map((k) => ({ value: k, label: DIALOGUE_LABEL[k].split("（")[0] }))} />
    </>
  );
}

export function EstimateLine({ value, className }: { value: Settings; className?: string }) {
  const e = estimate(value);
  return (
    <p className={clsx("m-0 font-mono text-[11px] text-t3", className)} style={{ letterSpacing: "0.06em" }}>
      预计约 {e.scenes} 个场景、{e.images} 张图 · 全部生成约 {Math.round(e.minutes)} 分钟 · 约 ¥{e.yuan.toFixed(1)}
    </p>
  );
}
