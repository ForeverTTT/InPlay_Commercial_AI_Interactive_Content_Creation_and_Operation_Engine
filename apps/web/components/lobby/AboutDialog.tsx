"use client";
// 关于 InPlay（顶栏"关于"打开）：页眉和底部按钮固定，中间七节内容在弹窗里滚动。
// 只写已经做好的功能；颜色全部用主题变量，深浅色自动跟随。
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useIdentity } from "@/lib/identity/IdentityProvider";

const STEPS = [
  ["I", "设定", "写下开场，选角色数、幕数和结局数"],
  ["II", "角色", "确认角色和头像，读一遍文字版故事"],
  ["III", "故事线", "在故事地图上调整分支和每一幕"],
  ["IV", "画面", "每一幕一张画，不满意就重画"],
  ["V", "发布", "公开到社区，或只通过链接分享"],
] as const;

const AGENTS = [
  ["意图 · 读懂你的想法", "提炼类型、基调和必须出现的内容，同时做安全检查"],
  ["角色 · 让人物立起来", "设计性格与关系，画头像，写出完整的文字版故事"],
  ["故事 · 搭好每一条路", "按幕搭建分支，自动检查死路和孤立场景，再写对白与选项"],
  ["画面 · 为每一幕掌镜", "参照角色头像作画，让同一个人在每一幕都认得出"],
] as const;

const CONTROL = [
  "每个阶段都要你确认才进入下一步，AI 不会替你发布",
  "角色确认后锁定，整部故事里人设前后一致",
  "任何一幕都能单独重写、重画，不用推倒重来",
  "发布后仍可修改，再发布成新版本",
];

const METRICS = ["游玩次数", "完成率", "每个选项的选择比例", "在哪一幕离开", "结局分布"];

const SCENARIOS = [
  ["文旅与城市", "把地标和传说做成可以走一遍的故事"],
  ["留学与新生", "在故事里先演练一遍落户、开户和租房"],
  ["企业培训", "把服务与合规情景变成可练习的选择"],
  ["品牌推广", "让玩家在选择里记住你想说的事"],
] as const;

const TEAM = [
  ["Linhan Li", "Agentic system designer"],
  ["Yitong Guo", "Product manager"],
  ["Yuntian Bao", "Play and analytics lead"],
  ["Yijia Li", "API manager"],
  ["Kexin Wang", "Application and deployment"],
  ["Xin Zhou", "Evaluation lead"],
  ["Yujia Fan", "Content and scenario owner"],
] as const;

function Section({ no, title, children, first }: { no: string; title: string; children: ReactNode; first?: boolean }) {
  return (
    <section className={first ? "py-5" : "border-t border-line py-5"}>
      <h3 className="font-mono text-[11px] text-goldtext" style={{ letterSpacing: "0.2em" }}>{no} · {title}</h3>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function AboutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const path = usePathname();
  const { user } = useIdentity();

  /** 关掉弹窗后去首页的某一节：在首页就平滑滚过去，不在首页就跳过去 */
  function goTo(id: "create" | "community") {
    onClose();
    if (id === "create" && !user) {
      router.push(`/login?next=${encodeURIComponent("/#create")}`);
      return;
    }
    if (path !== "/") {
      router.push(`/#${id}`);
      return;
    }
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // 等弹窗的滚动锁解除后再滚
    setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" }), 60);
    history.replaceState(null, "", `/#${id}`);
  }

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 grid place-items-center bg-[rgba(var(--scrim-rgb),0.6)] backdrop-blur-[6px] fade-in">
          <Dialog.Content className="flex max-h-[88vh] w-[680px] flex-col border border-line2 bg-bg1 outline-none rise">
            <header className="flex items-start justify-between border-b border-line px-8 pb-5 pt-7">
              <div>
                <p className="font-mono text-[11px] text-goldtext" style={{ letterSpacing: "0.2em" }}>ABOUT · INPLAY</p>
                <Dialog.Title className="mt-2 font-serif text-[26px] text-t1" style={{ letterSpacing: "0.04em" }}>关于 InPlay</Dialog.Title>
                <Dialog.Description className="mt-1 font-serif text-sm text-t2">每一幕，都由你决定</Dialog.Description>
              </div>
              <div className="flex flex-col items-end gap-6">
                <Dialog.Close asChild>
                  <button aria-label="关闭" className="text-t3 transition-colors hover:text-t1"><X size={18} strokeWidth={1.5} /></button>
                </Dialog.Close>
                <span className="slate" style={{ letterSpacing: "0.2em" }}>INTERACTIVE STORY STUDIO</span>
              </div>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto px-8">
              <Section no="01" title="这是什么" first>
                <p className="text-sm leading-7 text-t1">
                  InPlay 是一个互动故事工作室。写下一句开场，AI 会和你一起设计角色、写出完整故事、搭好分支和结局、为每一幕作画；
                  你随时修改、确认，再把它发布成一部人人能玩的故事。
                </p>
                <p className="mt-2 text-[13px] leading-7 text-t2">
                  和一篇静态的推文不同，玩家要亲手做选择、走到不同的结局。你也能看到他们在哪里犹豫、选了什么。
                </p>
              </Section>

              <Section no="02" title="一部故事怎么诞生">
                <ol className="grid grid-cols-5 border border-line">
                  {STEPS.map(([n, name, text], i) => (
                    <li key={n} className={i ? "border-l border-line p-3" : "p-3"}>
                      <span className="font-display text-gold">{n}</span>
                      <p className="mt-1 font-serif text-[13px] text-t1">{name}</p>
                      <p className="mt-1 text-[11px] leading-5 text-t2">{text}</p>
                    </li>
                  ))}
                </ol>
              </Section>

              <Section no="03" title="幕后的四位 AI 搭档">
                <ul className="grid grid-cols-2 gap-3">
                  {AGENTS.map(([name, text]) => (
                    <li key={name} className="border-l-2 border-teal py-0.5 pl-3">
                      <p className="font-serif text-[13px] text-t1">{name}</p>
                      <p className="mt-0.5 text-xs leading-6 text-t2">{text}</p>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-xs leading-6 text-t3">能同时做的事并行处理，生成在后台进行：你可以先去做别的，也可以随时取消。</p>
              </Section>

              <Section no="04" title="你始终说了算">
                <ul className="space-y-1">
                  {CONTROL.map((t) => (
                    <li key={t} className="flex gap-2 text-[13px] leading-7 text-t2"><span aria-hidden className="text-gold">·</span>{t}</li>
                  ))}
                </ul>
              </Section>

              <Section no="05" title="看得懂的数据">
                <ul className="flex flex-wrap gap-2">
                  {METRICS.map((m) => <li key={m} className="border border-line2 px-2.5 py-1 text-xs text-t2">{m}</li>)}
                </ul>
                <p className="mt-2 text-xs leading-6 text-t2">数据只给作者本人看；玩家匿名记录，不收集个人信息。</p>
              </Section>

              <Section no="06" title="适合谁">
                <ul className="grid grid-cols-2 gap-2">
                  {SCENARIOS.map(([name, text]) => (
                    <li key={name} className="bg-bg2 px-3 py-2.5">
                      <p className="font-serif text-[13px] text-t1">{name}</p>
                      <p className="mt-0.5 text-xs leading-6 text-t2">{text}</p>
                    </li>
                  ))}
                </ul>
              </Section>

              <Section no="07" title="幕后团队">
                <ul className="grid grid-cols-2 gap-x-6 gap-y-1">
                  {TEAM.map(([name, role]) => (
                    <li key={name} className="flex justify-between border-b border-dotted border-line py-1 text-xs">
                      <span className="text-t1">{name}</span><span className="text-t3">{role}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-[11px] leading-5 text-t3">
                  IBA6316 / MDS5370 课程项目 · Group 6 · 故事的文字与画面由 AI 辅助生成，作者审核后发布
                </p>
              </Section>
            </div>

            <footer className="flex justify-end gap-3 border-t border-line px-8 py-4">
              <button type="button" onClick={() => goTo("community")} className="btn-glass h-10 px-5 text-sm">逛逛社区</button>
              <button type="button" onClick={() => goTo("create")} className="btn-gold h-10 px-5 text-sm">
                开始创作 <span className="font-display text-[11px]" style={{ letterSpacing: "0.2em" }}>CREATE</span>
              </button>
            </footer>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
