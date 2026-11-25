"use client";
// 关于 InPlay（侧栏"关于"打开）：页眉和底部按钮固定，中间七节内容在弹窗里滚动。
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

/** 一节：左边编号和标题，右边内容；节与节之间只用细线分开（v4：去掉框框） */
function Section({ no, title, children, first }: { no: string; title: string; children: ReactNode; first?: boolean }) {
  return (
    <section className={first ? "grid grid-cols-[150px_minmax(0,1fr)] gap-5 py-[18px]" : "grid grid-cols-[150px_minmax(0,1fr)] gap-5 border-t border-line py-[18px]"}>
      <h3 className="m-0 flex flex-col gap-0.5"><span className="num text-xs font-normal text-t3">{no}</span><span className="text-sm font-semibold text-t1">{title}</span></h3>
      <div className="flex min-w-0 flex-col gap-2">{children}</div>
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
        <Dialog.Overlay className="fixed inset-0 z-50 grid place-items-center bg-[rgba(var(--scrim-rgb),0.55)] backdrop-blur-[8px] fade-in">
          <Dialog.Content className="flex max-h-[88vh] w-[780px] flex-col overflow-hidden rounded-[28px] border border-[var(--glass-line)] bg-[var(--glass-solid)] outline-none rise"
            style={{ boxShadow: "0 30px 80px var(--shadow)" }}>
            <header className="flex items-start justify-between border-b border-line px-[30px] pb-5 pt-[26px]">
              <div className="flex flex-col gap-1">
                <p className="kicker m-0">ABOUT · INPLAY</p>
                <Dialog.Title className="m-0 text-2xl font-semibold text-t1">关于 InPlay</Dialog.Title>
                <Dialog.Description className="m-0 text-sm text-t2">每一幕，都由你决定</Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button aria-label="关闭" className="inline-flex h-9 w-9 items-center justify-center rounded-[11px] border border-[var(--field-line)] bg-chip text-t2 transition-colors hover:text-t1"><X size={16} strokeWidth={1.6} /></button>
              </Dialog.Close>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto px-[30px] pb-2 pt-1">
              <Section no="01" title="这是什么" first>
                <p className="m-0 text-sm leading-[1.75] text-t1">
                  InPlay 是一个互动故事工作室。写下一句开场，AI 会和你一起设计角色、写出完整故事、搭好分支和结局、为每一幕作画；
                  你随时修改、确认，再把它发布成一部人人能玩的故事。
                </p>
                <p className="m-0 text-sm leading-[1.75] text-t2">
                  和一篇静态的推文不同，玩家要亲手做选择、走到不同的结局。你也能看到他们在哪里犹豫、选了什么。
                </p>
              </Section>

              <Section no="02" title="一部故事怎么诞生">
                <ol className="m-0 grid list-none grid-cols-5 gap-3.5 p-0">
                  {STEPS.map(([n, name, text]) => (
                    <li key={n} className="flex flex-col gap-0.5">
                      <span className="text-xs text-t3">{n}</span>
                      <b className="text-sm font-semibold text-t1">{name}</b>
                      <span className="text-xs leading-5 text-t3">{text}</span>
                    </li>
                  ))}
                </ol>
              </Section>

              <Section no="03" title="幕后的四位 AI 搭档">
                <p className="m-0 flex items-center gap-2.5 text-xs text-t3"><span aria-hidden className="fluid h-[22px] w-[22px]" />能同时做的事并行处理，生成在后台进行：你可以先去做别的，也可以随时取消。</p>
                <ul className="m-0 mt-1 grid list-none grid-cols-2 gap-x-6 gap-y-3 p-0">
                  {AGENTS.map(([name, text]) => (
                    <li key={name}>
                      <b className="text-sm font-semibold text-t1">{name}</b>
                      <p className="m-0 mt-0.5 text-xs leading-5 text-t3">{text}</p>
                    </li>
                  ))}
                </ul>
              </Section>

              <Section no="04" title="你始终说了算">
                <ul className="m-0 grid list-none grid-cols-2 gap-x-6 gap-y-1.5 p-0">
                  {CONTROL.map((t) => (
                    <li key={t} className="text-sm leading-6 text-t2">· {t}</li>
                  ))}
                </ul>
              </Section>

              <Section no="05" title="看得懂的数据">
                <p className="m-0 text-sm text-t2">{METRICS.join(" · ")}</p>
                <p className="m-0 text-xs leading-5 text-t3">数据只给作者本人看；玩家匿名记录，不收集个人信息。</p>
              </Section>

              <Section no="06" title="适合谁">
                <ul className="m-0 grid list-none grid-cols-4 gap-4 p-0">
                  {SCENARIOS.map(([name, text]) => (
                    <li key={name}>
                      <b className="text-sm font-semibold text-t1">{name}</b>
                      {name === "企业培训" && <span aria-hidden className="ml-1.5 inline-block h-[7px] w-[7px] rounded-full bg-gold align-middle" />}
                      <p className="m-0 mt-1 text-xs leading-5 text-t3">{text}</p>
                    </li>
                  ))}
                </ul>
              </Section>

              <Section no="07" title="幕后团队">
                <ul className="m-0 grid list-none grid-cols-4 gap-x-3.5 gap-y-2.5 p-0 text-[13px]">
                  {TEAM.map(([name, role]) => (
                    <li key={name}><b className="font-semibold text-t1">{name}</b><div className="text-xs text-t3">{role}</div></li>
                  ))}
                </ul>
                <p className="m-0 text-xs leading-5 text-t3">
                  IBA6316 / MDS5370 课程项目 · Group 6 · 故事的文字与画面由 AI 辅助生成，作者审核后发布
                </p>
              </Section>
            </div>

            <footer className="flex justify-end gap-2.5 border-t border-line px-[30px] py-4">
              <button type="button" onClick={() => goTo("community")} className="btn-glass h-10 px-5 text-sm">逛逛社区</button>
              <button type="button" onClick={() => goTo("create")} className="btn-gold h-10 px-5 text-sm">
                开始创作 <span className="kbd">CREATE</span>
              </button>
            </footer>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
