"use client";
// 发布成功（首映）：全屏浮层，左边 2:3 海报（发布时选的封面），右边"已发布"、片名、梗概、规模数字、可见性、分享链接，
// 底部一行三个下一步（试玩 / 社区 / 数据）。不再自动消失：Esc、点遮罩、右上角"继续编辑"关闭。
import * as Dialog from "@radix-ui/react-dialog";
import { BarChart3, Check, Copy, LayoutGrid, Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { withDefaults } from "@/lib/settings";
import { useStudio } from "@/lib/store/studio";
import type { VersionOut } from "@/lib/types";

export function PublishedBanner({ storyId, version, onClose, onData }:
  { storyId: string; version: VersionOut; onClose: () => void; onData: () => void }) {
  const router = useRouter();
  const s = useStudio();
  const [copied, setCopied] = useState(false);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const link = version.share_url || `${origin}/play/${storyId}?src=link`;
  const title = version.title || s.brief?.title || s.detail?.story.title || "";
  const logline = s.brief?.logline || s.detail?.story.logline || "";
  const minutes = withDefaults(s.detail?.settings).minutes;
  const isPublic = s.detail?.visibility === "public";
  const date = (version.published_at || "").slice(0, 10).replace(/-/g, ".");
  const stats = [
    [version.node_count ?? Object.keys(s.nodes).length, "场景"],
    [version.ending_count ?? Object.values(s.nodes).filter((n) => n.is_ending).length, "结局"],
    [Object.keys(s.characters).length, "角色"],
    [`${minutes[0]}–${minutes[1]}`, "分钟"],
  ] as const;
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2400); }
    catch { window.prompt("复制分享链接", link); }
  };
  const action = "flex h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap border border-line2 px-4 text-[13px] text-t1 transition-colors hover:border-gold hover:text-goldtext";

  return (
    <Dialog.Root open onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[65] grid place-items-center bg-[rgba(var(--scrim-rgb),0.9)] backdrop-blur-[6px] fade-in">
          <Dialog.Content className="relative w-[880px] max-w-[94vw] overflow-hidden rounded-[22px] border border-[var(--glass-line)] bg-[var(--glass-solid)] shadow-[0_14px_40px_var(--shadow)] px-9 pb-8 pt-7 outline-none rise"
            style={{ boxShadow: "0 40px 120px var(--shadow)" }}>
            {/* 一道金色光扫过一次 */}
            <span aria-hidden className="premiere-sweep pointer-events-none absolute inset-y-0 w-1/3" />
            <div className="relative flex items-center justify-between">
              <span className="font-mono text-[11px] text-goldtext">THE PREMIERE · 首映</span>
              <span className="flex items-center gap-5">
                <span className="slate">V{version.version_no}{date && ` · ${date}`}</span>
                <Dialog.Close className="text-xs text-t3 underline-offset-4 transition-colors hover:text-t1 hover:underline">
                  继续编辑
                </Dialog.Close>
              </span>
            </div>

            <div className="relative mt-6 grid grid-cols-[200px_minmax(0,1fr)] gap-8">
              <div className="relative aspect-[2/3] overflow-hidden border border-gold" style={{ boxShadow: "0 0 26px -8px var(--gold)" }}>
                {version.cover_url
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={version.cover_url} alt="" className="photo h-full w-full object-cover" />
                  : <span className="block h-full w-full bg-bg2" />}
                {/* 海报上的字固定是浅色：底部渐变固定用深色（浅色主题的遮罩色是米白，会看不清） */}
                <span aria-hidden className="absolute inset-0" style={{ background: "linear-gradient(transparent 40%, rgba(7,8,10,0.88))" }} />
                <span className="absolute inset-x-3 bottom-3">
                  <span className="block text-[10px]" style={{ color: "rgba(255,255,255,0.75)" }}>NOW SHOWING</span>
                  <span className="mt-1 block text-base font-semibold leading-snug text-white">{title}</span>
                </span>
              </div>

              <div className="flex min-w-0 flex-col">
                <Dialog.Title className="flex items-center gap-2.5 text-[28px] font-semibold leading-none text-t1"><span aria-hidden className="h-2.5 w-2.5 rounded-full bg-good" />已发布</Dialog.Title>
                <p className="mt-3 text-lg font-medium text-t1">《{title}》</p>
                <Dialog.Description className="mt-2 line-clamp-2 text-[13px] leading-6 text-t2">{logline || "故事已经可以玩了。"}</Dialog.Description>

                <div className="mt-5 flex items-center gap-7 border-y border-line py-3">
                  {stats.map(([n, label]) => (
                    <span key={label} className="flex flex-col">
                      <span className="font-display text-[22px] leading-tight text-t1">{n}</span>
                      <span className="font-mono text-[10px] text-t3">{label}</span>
                    </span>
                  ))}
                  <span className={isPublic ? "ml-auto border border-line2 px-2.5 py-1 text-xs text-good" : "ml-auto border border-line2 px-2.5 py-1 text-xs text-t2"}>
                    ● {isPublic ? "已公开到社区" : "不公开，只能通过链接进入"}
                  </span>
                </div>

                <div className="mt-4 flex overflow-hidden rounded-2xl border border-line">
                  <span className="num min-w-0 flex-1 truncate px-3 py-2.5 text-xs text-t2" title={link}>{link}</span>
                  <button type="button" onClick={() => void copy()} className="btn-gold h-auto shrink-0 gap-2 px-5 text-[13px]">
                    {copied ? <><Check size={14} />已复制</> : <><Copy size={14} />复制链接</>}
                  </button>
                </div>

                <div className="mt-4 flex gap-3">
                  <button type="button" className={action} onClick={() => window.open(`/play/${storyId}?src=link`, "_blank")}>
                    <Play size={14} strokeWidth={1.6} />像玩家一样玩一遍
                  </button>
                  <button type="button" className={action} onClick={() => { onClose(); router.push("/#community"); }}>
                    <LayoutGrid size={14} strokeWidth={1.6} />去社区看看
                  </button>
                  <button type="button" className={action} onClick={() => { onData(); onClose(); }}>
                    <BarChart3 size={14} strokeWidth={1.6} />查看数据
                  </button>
                </div>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
