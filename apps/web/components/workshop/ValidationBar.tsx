"use client";
// 校验条（界面设计 6.1、6.3）：只在有问题时出现，ember 色；点"定位"把地图移到对应位置并选中
import { AlertTriangle, ChevronDown, ChevronUp } from "lucide-react";
import { useMemo, useState } from "react";
import { useStudio } from "@/lib/store/studio";
import { focusOn } from "./map/StoryMap";

export function ValidationBar({ mode }: { mode: "full" | "confirm" }) {
  const s = useStudio();
  const [open, setOpen] = useState(false);
  const report = useMemo(() => s.report(mode), [s.nodes, s.edges, s.characters, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const errors = report.issues.filter((i) => i.severity === "error");
  const warns = report.issues.filter((i) => i.severity === "warn");
  if (!errors.length && !warns.length) return null;
  const list = [...errors, ...warns];
  const kindOf = (id: string): "node" | "edge" | null => (s.nodes[id] ? "node" : s.edges[id] ? "edge" : null);
  const shown = open ? list : list.slice(0, 2);
  return (
    <div className={`absolute inset-x-0 bottom-0 z-20 border-t bg-bg1 px-6 py-2.5 rise ${errors.length ? "border-ember" : "border-line"}`}>
      <div className="flex items-start gap-4">
        <AlertTriangle size={16} strokeWidth={1.5} className={`mt-0.5 shrink-0 ${errors.length ? "text-ember" : "text-t3"}`} />
        <span className={`shrink-0 text-sm ${errors.length ? "text-ember" : "text-t2"}`}>
          {errors.length ? `${errors.length} 处需要处理` : `${warns.length} 条建议`}
        </span>
        <ul className={`min-w-0 flex-1 ${open ? "max-h-[180px] space-y-1.5 overflow-y-auto" : "flex flex-wrap gap-x-6 gap-y-1"}`}>
          {shown.map((i, k) => {
            const kind = i.target ? kindOf(i.target) : null;
            return (
              <li key={`${i.code}-${i.target}-${k}`} className="flex items-center gap-3 text-sm">
                <span className={i.severity === "error" ? "text-t1" : "text-t3"}>{i.message}</span>
                {kind && (
                  <button onClick={() => focusOn(kind, i.target!)} className="shrink-0 text-xs text-gold hover:text-goldhi">定位</button>
                )}
              </li>
            );
          })}
        </ul>
        {list.length > 2 && (
          <button onClick={() => setOpen((v) => !v)} className="flex shrink-0 items-center gap-1 text-xs text-t2 hover:text-t1">
            {open ? <>收起 <ChevronDown size={14} strokeWidth={1.5} /></> : <>全部 {list.length} 条 <ChevronUp size={14} strokeWidth={1.5} /></>}
          </button>
        )}
      </div>
    </div>
  );
}
