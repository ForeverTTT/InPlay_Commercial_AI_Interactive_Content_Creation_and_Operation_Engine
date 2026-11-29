// 镜头 10–13：知识库 → 故事流向 → 培训报告 → 收尾（口号 + 课程与团队）
import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { AI, AiRing, AppWindow, C, count, Cursor, ease, FrameBg, Fluid, gen, inOut, lerp, MainSide, ModuleTag, p, Photo, pressScale, rise, SampleNote, SANS, shotT, wordAt } from "./theme";
import { Wordmark } from "./shots1";

const panel: React.CSSProperties = {
  background: "linear-gradient(180deg, rgba(255,255,255,0.8) 0%, rgba(255,255,255,0.58) 100%)", border: "1.5px solid rgba(255,255,255,0.9)", borderRadius: 28,
  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.7), 0 14px 40px rgba(40,55,90,0.1)",
};

// ---------- 镜头 10：知识库 ----------
const CATS: [string, string, number][] = [["壹", "身份核验", 3], ["贰", "大额转账", 4], ["叁", "反诈识别", 4], ["肆", "客户沟通", 2], ["伍", "报告与升级", 3]];
const POINTS = [
  { no: "02·01", t: "核实收款人与用途", kind: "规定", sum: "办理 5 万元以上转账前，应当核实收款人身份、与客户的关系及资金用途。客户情绪急迫、反复催促，本身就是需要放慢核实的信号。", rule: "收款人信息与客户陈述不一致时，暂停办理并报告业务主管" },
  { no: "02·02", t: "风险提示与签字", kind: "规定", sum: "向陌生账户的大额转账，须向客户书面提示风险，由客户本人签字确认并留存影像。", rule: "不得代客户签字或省略提示" },
  { no: "02·03", t: "红旗信号", kind: "定义", sum: "对方要求“马上汇、别告诉家人”；收款人为远房亲戚但无法当面联系；客户边办理边接听陌生来电……" },
];
export const S10Knowledge: React.FC = () => {
  const f = useCurrentFrame();
  const tUp = wordAt(10, "upload", 4), tKb = wordAt(10, "knowledge", 60), tBase = wordAt(10, "base", 70), tVerdict = wordAt(10, "verdict", 100), tSrc = wordAt(10, "source", 150);
  const fly = inOut(p(f, tUp, tUp + 18));
  const steps = ["切分小节", "建立索引", "总结知识点", "完成"];
  const stepAt = (i: number) => tUp + 20 + i * Math.max(6, (tKb - tUp - 22) / 4);
  const srcOpen = ease(p(f, tSrc - 8, tSrc + 6));
  const stats: [string, number][] = [["知识分类", 5], ["知识点", 16], ["硬性规定", 6], ["原文小节", 17], ["在用故事", 1]];
  return (
    <FrameBg>
      <AppWindow side={<MainSide active="kb" />}>
        <ModuleTag f={f} en="KNOWLEDGE BASE" zh="知识库" at={2} out={shotT(10).frames} />
        <div style={{ position: "absolute", inset: "130px 34px 34px", display: "flex", gap: 22 }}>
          {/* 左：知识库和目录 */}
          <div style={{ ...panel, width: 330, padding: "26px 22px", flexShrink: 0 }}>
            <div style={{ fontSize: 14, color: C.ink3 }}>LIBRARY</div>
            <div style={{ fontSize: 23, fontWeight: 600, marginTop: 4 }}>我的知识库</div>
            <div style={{ marginTop: 16, padding: "14px 0", borderTop: `1px solid ${C.line}`, borderBottom: `1px solid ${C.line}` }}>
              <div style={{ fontSize: 18, fontWeight: 600 }}>示例银行柜面业务规范</div>
              <div style={{ fontSize: 14, color: C.ink3, marginTop: 4 }}>柜面业务 · {f >= stepAt(3) ? "已就绪 · 16 个知识点" : "处理中…"}</div>
            </div>
            <div style={{ fontSize: 14, color: C.ink3, marginTop: 26 }}>CONTENTS</div>
            <div style={{ fontSize: 19, fontWeight: 600, margin: "4px 0 10px" }}>目录</div>
            {CATS.map(([no, t, k], i) => (
              <div key={t} style={{ display: "flex", gap: 12, alignItems: "baseline", padding: "9px 0", fontSize: 17, ...rise(f, tBase + i * 3, 10, 14) }}>
                <span style={{ color: C.ink3, width: 24 }}>{no}</span><span style={{ flex: 1 }}>{t}</span><span style={{ color: C.ink3 }}>{k}</span>
              </div>
            ))}
          </div>
          {/* 右：知识库主体 */}
          <div style={{ ...panel, flex: 1, padding: "28px 34px", position: "relative", overflow: "hidden" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <div style={{ fontSize: 14, color: C.ink3 }}>KNOWLEDGE BASE</div>
                <div style={{ fontSize: 38, fontWeight: 600, marginTop: 4 }}>示例银行柜面业务规范</div>
                <div style={{ fontSize: 16, color: C.ink3, marginTop: 6 }}><span style={{ padding: "3px 12px", borderRadius: 10, background: "rgba(22,28,43,0.05)", marginRight: 8 }}>柜面业务</span>来源于 1 份文件</div>
              </div>
              <span style={{ height: 54, padding: "0 26px", borderRadius: 16, background: C.navy, color: "#fff", display: "inline-flex", alignItems: "center", fontSize: 19, fontWeight: 600, transform: `scale(${pressScale(f, tUp + 18)})` }}>上传 TXT</span>
            </div>
            {/* 处理进度 */}
            <div style={{ display: "flex", gap: 10, marginTop: 22 }}>
              {steps.map((s, i) => {
                const done = f >= stepAt(i);
                const act = !done && (i === 0 ? f >= tUp + 18 : f >= stepAt(i - 1));
                return (
                  <div key={s} style={{ flex: 1, display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", borderRadius: 16, fontSize: 17,
                    background: done ? "rgba(79,149,120,0.1)" : act ? "#fff" : "rgba(22,28,43,0.035)", color: done ? C.good : act ? C.ink : C.ink4, fontWeight: act ? 600 : 500 }}>
                    {done ? "✓" : act ? <Fluid size={16} spin={f * 4} /> : "○"}{s}
                  </div>
                );
              })}
            </div>
            {/* 统计 */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(5,1fr)", marginTop: 18, borderRadius: 20, background: "rgba(255,255,255,0.85)", border: "1.5px solid #fff", overflow: "hidden" }}>
              {stats.map(([k, v], i) => (
                <div key={k} style={{ padding: "16px 22px", borderLeft: i ? `1px solid ${C.line}` : undefined }}>
                  <div style={{ fontSize: 14, color: C.ink3 }}>{k}</div>
                  <div style={{ fontSize: 38, fontWeight: 500, marginTop: 4, color: k === "硬性规定" ? C.bad : C.ink }}>{count(f, tKb - 12, tKb + 12, v)}</div>
                </div>
              ))}
            </div>
            {/* 知识点 */}
            <div style={{ marginTop: 18, fontSize: 24, fontWeight: 600, ...rise(f, tBase, 10) }}><span style={{ color: C.ink3, marginRight: 12 }}>贰</span>大额转账<span style={{ fontSize: 15, color: C.ink3, fontWeight: 400, marginLeft: 14 }}>4 个知识点，其中 2 条硬性规定</span></div>
            {POINTS.map((pt, i) => (
              <div key={pt.no} style={{ display: "grid", gridTemplateColumns: "70px 1fr 200px", gap: 18, padding: "16px 0", borderTop: `1px solid ${C.line}`, fontSize: 17, ...rise(f, tVerdict - 14 + i * 5, 10, 16) }}>
                <span style={{ color: C.ink3, fontSize: 15, paddingTop: 3 }}>{pt.no}</span>
                <div>
                  <div><b style={{ fontSize: 20, fontWeight: 600 }}>{pt.t}</b><span style={{ marginLeft: 10, fontSize: 13, color: pt.kind === "规定" ? C.bad : C.ink3 }}>{pt.kind}</span></div>
                  <div style={{ color: C.ink2, marginTop: 6, lineHeight: 1.6 }}>{pt.sum}</div>
                  {pt.rule && <div style={{ color: C.bad, marginTop: 6, fontSize: 16 }}>硬性规定：{pt.rule}</div>}
                  {i === 0 && (
                    <div style={{ overflow: "hidden", height: srcOpen * 120, marginTop: srcOpen * 10 }}>
                      <div style={{ padding: "14px 18px", borderRadius: 16, background: "rgba(22,28,43,0.04)", fontSize: 16, lineHeight: 1.7, color: C.ink2 }}>
                        <div style={{ fontSize: 13, color: C.ink3 }}>柜面业务规范.txt · 大额转账 › 核实收款人与用途 · 第 22–24 行</div>
                        <span style={{ background: `linear-gradient(90deg,#efe3bf ${p(f, tSrc, tSrc + 14) * 100}%, transparent 0)`, color: C.ink }}>收款人信息与客户陈述不一致时，应当暂停办理并报告业务主管，</span>不得先行开单……
                      </div>
                    </div>
                  )}
                </div>
                <div style={{ fontSize: 14, color: C.ink3 }}>大额转账 › {pt.t}<div style={{ marginTop: 8, color: i === 0 && f >= tSrc - 8 ? C.navy : C.blue, fontWeight: 500 }}>查看原文</div></div>
              </div>
            ))}
          </div>
        </div>
        {/* 飞进来的 TXT 文件 */}
        {fly < 1 && (
          <div style={{ position: "absolute", left: lerp(120, 1330, fly), top: lerp(820, 150, fly) - Math.sin(fly * Math.PI) * 140, opacity: p(f, tUp - 4, tUp + 2) * (1 - p(f, tUp + 14, tUp + 18)),
            transform: `scale(${lerp(1, 0.6, fly)}) rotate(${lerp(-8, 0, fly)}deg)`, width: 190, padding: "18px 16px", borderRadius: 18, background: "#fff", boxShadow: "0 20px 50px rgba(40,55,90,0.25)", zIndex: 30 }}>
            <div style={{ width: 46, height: 56, borderRadius: 8, background: "#e8edf7", display: "flex", alignItems: "flex-end", justifyContent: "center", paddingBottom: 6, fontSize: 12, fontWeight: 700, color: C.blue }}>TXT</div>
            <div style={{ fontSize: 15, fontWeight: 600, marginTop: 10 }}>柜面业务规范.txt</div>
          </div>
        )}
        <Cursor f={f} appear={tSrc - 26} keys={[[tSrc - 26, 1500, 900], [tSrc - 9, 1648, 596]]} clicks={[tSrc - 9]} />
        <SampleNote />
      </AppWindow>
    </FrameBg>
  );
};

// ---------- 镜头 11：看板 · 故事流向 ----------
type FN = { k: string; t: string; x: number; y: number };
const FNODES: FN[] = [
  { k: "s", t: "晨间三号窗", x: 30, y: 230 },
  { k: "a", t: "疑点浮现", x: 280, y: 120 }, { k: "b", t: "匆忙开单", x: 280, y: 380 },
  { k: "c", t: "核实分岔", x: 530, y: 40 }, { k: "d", t: "主管到场", x: 530, y: 200 }, { k: "e", t: "最后十分钟", x: 530, y: 400 },
  { k: "E1", t: "守住五十万", x: 1020, y: 80 }, { k: "E2", t: "钱在心远", x: 1020, y: 260 }, { k: "E3", t: "转出之后", x: 1020, y: 440 },
];
const FLINKS: [string, string, number][] = [
  ["s", "a", 0.58], ["s", "b", 0.42], ["a", "c", 0.26], ["a", "d", 0.32], ["b", "e", 0.28], ["b", "E3", 0.14],
  ["c", "E1", 0.16], ["c", "E2", 0.06], ["c", "e", 0.04], ["d", "E1", 0.18], ["d", "E2", 0.08], ["d", "e", 0.06],
  ["e", "E1", 0.12], ["e", "E2", 0.1], ["e", "E3", 0.16],
];
const FW = 150, FH = 50;
const dataColor = (v: number) => (v > 0.3 ? "#2d55c4" : v > 0.15 ? "#5b84f5" : v > 0.08 ? "#9cb6fb" : "#c9d6f6");
export const S11Flow: React.FC = () => {
  const f = useCurrentFrame();
  const tHes = wordAt(11, "hesitate", 50), tPaths = wordAt(11, "paths", 70), tDrop = wordAt(11, "drop", 100);
  const byK = Object.fromEntries(FNODES.map((n) => [n.k, n]));
  const col = (n: FN) => Math.round(n.x / 250);
  const grow = (n: FN) => Math.min(tPaths - 10, tHes - 18) + col(n) * 7;
  const zoom = 1 + 0.12 * ease(p(f, tHes - 6, tHes + 6)) * (1 - ease(p(f, tPaths - 6, tPaths + 6)));
  const stats: [string, string, string?][] = [["游玩", count(f, 6, 30, 1284).toLocaleString()], ["玩家", count(f, 6, 30, 963).toString()], ["完成率", `${count(f, 6, 30, 86)}%`], ["中途离开", `${count(f, 6, 30, 14)}%`, C.bad]];
  const ends = [{ t: "守住五十万", img: "tl_scene05.webp", s: 46, c: C.good, l: "GOOD" }, { t: "钱在心远", img: "tl_scene07.webp", s: 24, c: C.blue, l: "OPEN" }, { t: "转出之后", img: "tl_scene06.webp", s: 30, c: C.bad, l: "BAD" }];
  return (
    <FrameBg>
      <AppWindow side={<MainSide active="board" />}>
        <ModuleTag f={f} en="ANALYTICS" zh="看板 · 流量分析" at={2} out={shotT(11).frames} />
        <div style={{ position: "absolute", inset: "122px 34px 34px", display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ ...panel, padding: "18px 24px", display: "flex", alignItems: "center", gap: 20 }}>
            <Photo src={gen("tl_scene01.webp")} style={{ width: 120, height: 82, borderRadius: 18, flexShrink: 0 }} />
            <div style={{ flex: 1 }}><div style={{ fontSize: 30, fontWeight: 600 }}>柜面大额转账</div><div style={{ fontSize: 15, color: C.ink3, marginTop: 4 }}>第 1 版 · 企业内部 · 9 个场景 · 3 个结局</div></div>
            <div style={{ display: "flex", padding: 4, borderRadius: 14, background: "rgba(22,28,43,0.04)", fontSize: 16 }}>
              {["今天", "7 天", "30 天", "全部"].map((r, i) => <span key={r} style={{ padding: "8px 16px", borderRadius: 11, background: i === 2 ? "#fff" : undefined, fontWeight: i === 2 ? 600 : 400, color: i === 2 ? C.ink : C.ink2 }}>{r}</span>)}
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 16 }}>
            {stats.map(([k, v, c]) => (
              <div key={k} style={{ ...panel, padding: "16px 22px" }}><div style={{ fontSize: 15, color: C.ink3 }}>{k}</div><div style={{ fontSize: 40, fontWeight: 500, marginTop: 4, color: c ?? C.ink }}>{v}</div></div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 18, flex: 1, minHeight: 0 }}>
            <div style={{ ...panel, flex: 1, padding: "18px 22px", position: "relative", overflow: "hidden" }}>
              <div style={{ fontSize: 14, color: C.ink3 }}>THE STORY FLOW</div><div style={{ fontSize: 22, fontWeight: 600 }}>故事流向</div>
              <div style={{ position: "absolute", left: 22, top: 80, width: 1180, height: 540, transform: `scale(${zoom * 0.86})`, transformOrigin: "16% 48%" }}>
                <svg width={1180} height={540} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
                  {FLINKS.map(([a, b, v], i) => {
                    const A = byK[a], B = byK[b];
                    const t = p(f, grow(A), grow(A) + 14);
                    const x1 = A.x + FW, y1 = A.y + FH / 2, x2 = B.x, y2 = B.y + FH / 2, mx = (x1 + x2) / 2;
                    const hot = f >= tHes - 6 && f < tPaths && a === "s";
                    return <path key={i} d={`M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`} fill="none" stroke={dataColor(v)} strokeOpacity={hot ? 1 : 0.85}
                      strokeWidth={Math.max(2, v * 46) * (0.3 + 0.7 * t)} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - t} strokeLinecap="round" />;
                  })}
                </svg>
                {FNODES.map((n) => {
                  const end = n.k.startsWith("E");
                  return (
                    <div key={n.k} style={{ position: "absolute", left: n.x, top: n.y, width: FW, height: FH, borderRadius: 14, background: "rgba(255,255,255,0.96)", display: "flex", alignItems: "center", justifyContent: "center",
                      fontSize: 16, fontWeight: 600, boxShadow: n.k === "s" ? `0 0 0 2px ${C.navy}` : "0 4px 14px rgba(40,55,90,0.1)", borderTop: end ? `3px solid ${n.k === "E5" ? C.bad : n.k <= "E2" ? C.good : C.blue}` : undefined,
                      opacity: p(f, n.k === "s" ? 0 : grow(n) - 6, (n.k === "s" ? 0 : grow(n) - 6) + 8) }}>{n.t}</div>
                  );
                })}
                {/* 最难抉择 */}
                <div style={{ position: "absolute", left: 120, top: 150, padding: "10px 16px", borderRadius: 14, background: C.navy, color: "#fff", fontSize: 18, fontWeight: 600, ...rise(f, tHes - 4, 8, 10) }}>58% / 42% · 最难抉择</div>
                {/* 流失 */}
                <div style={{ position: "absolute", left: 280 + FW - 14, top: 380 - 14, width: 30, height: 30, borderRadius: "50%", background: C.bad, color: "#fff", fontSize: 15, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", transform: `scale(${ease(p(f, tDrop - 2, tDrop + 6))})` }}>9</div>
                <div style={{ position: "absolute", left: 280 + FW + 24, top: 370, padding: "8px 14px", borderRadius: 12, background: "#fff", color: C.bad, fontSize: 17, fontWeight: 600, boxShadow: "0 10px 24px rgba(192,98,95,0.2)", ...rise(f, tDrop + 2, 8, 8) }}>在这里离开 33%</div>
              </div>
            </div>
            {/* 结局图鉴 */}
            <div style={{ ...panel, width: 380, padding: "18px 20px", display: "grid", gridTemplateColumns: "1fr", gridTemplateRows: "auto 1fr 1fr 1fr", gap: 12 }}>
              <div><div style={{ fontSize: 14, color: C.ink3 }}>THE ENDINGS</div><div style={{ fontSize: 22, fontWeight: 600 }}>结局图鉴</div></div>
              {ends.map((e, i) => {
                const t = ease(p(f, tPaths + 6 + i * 5, tPaths + 18 + i * 5));
                return (
                  <div key={e.t} style={{ position: "relative", borderRadius: 18, overflow: "hidden", opacity: t, transform: `perspective(600px) rotateY(${(1 - t) * 70}deg)` }}>
                    <Photo src={gen(e.img)} style={{ position: "absolute", inset: 0 }} />
                    <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(20,27,45,0.05) 30%, rgba(20,27,45,0.85))" }} />
                    <span style={{ position: "absolute", left: 10, top: 10, padding: "2px 10px", borderRadius: 99, background: "rgba(255,255,255,0.9)", color: e.c, fontSize: 12, fontWeight: 700 }}>{e.l}</span>
                    <div style={{ position: "absolute", left: 14, bottom: 12, color: "#fff" }}><div style={{ fontSize: 16, fontWeight: 600 }}>{e.t}</div><div style={{ fontSize: 30, fontWeight: 600 }}>{Math.round(e.s * t)}%</div></div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        <SampleNote />
      </AppWindow>
    </FrameBg>
  );
};

// ---------- 镜头 12：培训报告 + AI 建议 ----------
const BARS: [string, number][] = [["身份核验", 0.84], ["大额转账核实", 0.46], ["反诈识别", 0.57], ["客户沟通", 0.73], ["报告与升级", 0.66]];
const ADVICE = "「大额转账核实」做对率只有 46%：近一半学员在老人催促下直接开了转账单。建议在第一幕加一次回拨核实的练习，并在判定卡里突出《核实收款人与用途》原文。";
export const S12Report: React.FC = () => {
  const f = useCurrentFrame();
  const tMiss = wordAt(12, "missing", 50), tSug = wordAt(12, "suggests", 85);
  const clickAt = tSug - 10;
  const typed = Math.floor(ADVICE.length * p(f, tSug - 4, tSug + 34));
  return (
    <FrameBg>
      <AppWindow side={<MainSide active="board" />}>
        <ModuleTag f={f} en="TRAINING REPORT" zh="培训报告" at={2} out={shotT(12).frames} />
        <div style={{ position: "absolute", inset: "122px 34px 34px", display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", padding: "0 6px" }}>
            <div><div style={{ fontSize: 15, color: C.ink3 }}>TRAINING REPORT · 培训分析报告</div><div style={{ fontSize: 34, fontWeight: 600, marginTop: 4 }}>柜面大额转账</div><div style={{ fontSize: 15, color: C.ink3, marginTop: 4 }}>柜面业务 · 近 30 天 · 1,284 局</div></div>
            <div style={{ display: "flex", gap: 12 }}>
              <span style={{ height: 54, padding: "0 22px", borderRadius: 16, background: "rgba(255,255,255,0.8)", border: "1.5px solid #fff", display: "inline-flex", alignItems: "center", fontSize: 18 }}>打印 / 导出 PDF</span>
              <span style={{ height: 54, padding: "0 24px", borderRadius: 16, background: AI, color: C.navy, display: "inline-flex", alignItems: "center", fontSize: 18, fontWeight: 600, boxShadow: "0 8px 22px rgba(150,140,240,0.35)", transform: `scale(${pressScale(f, clickAt)})` }}>生成分析</span>
            </div>
          </div>
          <div style={{ display: "flex", gap: 18, flex: 1, minHeight: 0 }}>
            <div style={{ ...panel, flex: 1.15, padding: "24px 30px" }}>
              <div style={{ fontSize: 22, fontWeight: 600 }}><span style={{ fontSize: 14, padding: "3px 10px", borderRadius: 99, background: "rgba(22,28,43,0.05)", marginRight: 12, color: C.ink2 }}>02</span>分类与知识点掌握度</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 22, marginTop: 26 }}>
                {BARS.map(([k, v], i) => {
                  const t = ease(p(f, 6 + i * 4, 30 + i * 4));
                  const low = v < 0.6;
                  const flash = low ? 1 + 0.25 * Math.sin(Math.max(0, p(f, tMiss - 2, tMiss + 16)) * Math.PI * 2) * (f > tMiss - 2 && f < tMiss + 16 ? 1 : 0) : 1;
                  return (
                    <div key={k} style={{ display: "grid", gridTemplateColumns: "190px 1fr 70px", alignItems: "center", gap: 18, fontSize: 19 }}>
                      <span style={{ color: C.ink2 }}>{k}</span>
                      <span style={{ position: "relative", height: 18, borderRadius: 99, background: "rgba(22,28,43,0.05)" }}>
                        <span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${v * 100 * t}%`, borderRadius: 99, filter: `brightness(${flash})`,
                          background: low ? "linear-gradient(90deg,#eab9b6,#d99996)" : "linear-gradient(90deg,#b9d8c9,#7fb39b)" }} />
                        <span style={{ position: "absolute", left: "60%", top: -6, bottom: -6, width: 2, background: "rgba(22,28,43,0.25)" }} />
                      </span>
                      <span style={{ textAlign: "right", color: low ? C.bad : C.ink, fontWeight: 600 }}>{Math.round(v * 100 * t)}%</span>
                    </div>
                  );
                })}
              </div>
              <div style={{ fontSize: 14, color: C.ink3, marginTop: 24 }}>做对率低于 60% 标红 · 竖线为 60% 达标线</div>
            </div>
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 18 }}>
              <div style={{ ...panel, padding: "22px 28px" }}>
                <div style={{ fontSize: 22, fontWeight: 600 }}><span style={{ fontSize: 14, padding: "3px 10px", borderRadius: 99, background: "rgba(22,28,43,0.05)", marginRight: 12, color: C.ink2 }}>05</span>风险行为分布</div>
                <div style={{ display: "flex", gap: 3, height: 22, borderRadius: 99, overflow: "hidden", marginTop: 20, background: "rgba(22,28,43,0.05)" }}>
                  {[[0.62, "#9cc6b2"], [0.21, "#e3c99a"], [0.17, "#e2aeab"]].map(([v, c], i) => <span key={i} style={{ width: `${(v as number) * 100 * ease(p(f, 14 + i * 8, 34 + i * 8))}%`, background: c as string }} />)}
                </div>
                <div style={{ display: "flex", gap: 22, marginTop: 12, fontSize: 16, color: C.ink2 }}><span>● 合规 62%</span><span>● 有风险 21%</span><span>● 违规 17%</span></div>
              </div>
              <AiRing style={{ flex: 1 }} inner={{ height: "100%", padding: "24px 28px", display: "flex", gap: 18 }}>
                <Fluid size={52} spin={f * 3} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 15, color: C.ink3 }}>AI 分析 · 改进建议</div>
                  <div style={{ fontSize: 21, lineHeight: 1.75, color: C.ink, marginTop: 8 }}>
                    {f < tSug ? <span style={{ color: C.ink3 }}>点“生成分析”，AI 会根据统计写出结论和改进建议。</span> : <>{ADVICE.slice(0, typed)}<span style={{ display: "inline-block", width: 2, height: 22, background: C.blue, marginLeft: 2, verticalAlign: -3, opacity: typed < ADVICE.length ? 1 : 0 }} /></>}
                  </div>
                </div>
              </AiRing>
            </div>
          </div>
        </div>
        <Cursor f={f} appear={clickAt - 16} keys={[[clickAt - 16, 1300, 700], [clickAt, 1716, 168]]} clicks={[clickAt]} />
        <SampleNote />
      </AppWindow>
    </FrameBg>
  );
};

// ---------- 镜头 13：收尾 ----------
const TEAM = "Linhan Li · Yitong Guo · Yuntian Bao · Yijia Li · Kexin Wang · Xin Zhou · Yujia Fan";
export const S13Close: React.FC = () => {
  const f = useCurrentFrame();
  const tStart = wordAt(13, "start", 45), tInPlay = wordAt(13, "inplay", 90);
  const conv = inOut(p(f, 0, 22));
  const fan = ease(p(f, 18, 40));
  const fanOut = p(f, tInPlay - 14, tInPlay - 2);
  const cards = [gen("tl_scene03.webp"), gen("tl_scene01.webp"), gen("tl_scene05.webp")];
  const minis = [
    { x: -560, y: -250, node: <div style={{ padding: 18, height: "100%", background: "#fff" }}><div style={{ height: "100%", borderRadius: 14, background: AI, padding: 2 }}><div style={{ height: "100%", borderRadius: 12, background: "#fff", padding: 14, fontSize: 16, color: C.ink2 }}>一个新入职的银行柜员……</div></div></div> },
    { x: 560, y: -250, node: <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 6, padding: 12, height: "100%", background: "#eef1f6" }}>{["00", "01", "02", "03", "04", "05", "07", "08"].map((k) => <Photo key={k} src={gen(`tl_scene${k}.webp`)} style={{ borderRadius: 8 }} />)}</div> },
    { x: -560, y: 250, node: <Photo src={gen("tl_scene00.webp")} style={{ height: "100%" }} /> },
    { x: 560, y: 250, node: <div style={{ padding: 18, height: "100%", background: "#fff", display: "flex", flexDirection: "column", gap: 12, justifyContent: "center" }}>{[0.82, 0.42, 0.71].map((v, i) => <span key={i} style={{ height: 14, width: `${v * 100}%`, borderRadius: 99, background: v < 0.6 ? "#d99996" : "#7fb39b" }} />)}</div> },
  ];
  return (
    <AbsoluteFill style={{ fontFamily: SANS, background: "radial-gradient(1200px 800px at 80% 10%, #dfe6f6 0%, rgba(223,230,246,0) 60%), radial-gradient(900px 700px at 10% 90%, #ece7f7 0%, rgba(236,231,247,0) 60%), #eef1f6" }}>
      {/* 四个画面向中间汇聚 */}
      {minis.map((m, i) => (
        <div key={i} style={{ position: "absolute", left: 960 - 200, top: 540 - 120, width: 400, height: 240, borderRadius: 24, overflow: "hidden", boxShadow: "0 24px 60px rgba(40,55,90,0.2)",
          transform: `translate(${m.x * (1 - conv)}px, ${m.y * (1 - conv)}px) scale(${lerp(1, 0.5, conv)})`, opacity: 1 - fan }}>{m.node}</div>
      ))}
      {/* 合成首页的扇形剧照 */}
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", opacity: fan * (1 - fanOut) }}>
        <div style={{ display: "flex", alignItems: "center", transform: `translateY(-110px) scale(${lerp(0.7, 0.9, fan)})` }}>
          {cards.map((src, i) => (
            <div key={i} style={{ width: i === 1 ? 330 : 290, height: i === 1 ? 520 : 460, borderRadius: 30, overflow: "hidden", margin: i === 1 ? 0 : "0 -60px", zIndex: i === 1 ? 3 : 1,
              transform: `rotate(${(i - 1) * 7 * fan}deg) translateY(${i === 1 ? -20 : 26}px)`, boxShadow: "0 30px 70px rgba(20,27,45,0.3), 0 0 0 1.5px rgba(255,255,255,0.7)" }}>
              <Photo src={src} style={{ width: "100%", height: "100%" }} />
            </div>
          ))}
        </div>
      </AbsoluteFill>
      {/* 口号 */}
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", opacity: 1 - fanOut }}>
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 150, textAlign: "center", color: C.navy }}>
          <div style={{ fontSize: 54, fontWeight: 600, letterSpacing: "-0.02em", ...rise(f, 4, 12) }}>Stop training for the test.</div>
          <div style={{ fontSize: 54, fontWeight: 600, letterSpacing: "-0.02em", marginTop: 6, ...rise(f, tStart - 2, 12) }}>Start training <span style={{ background: AI, WebkitBackgroundClip: "text", color: "transparent" }}>for the moment.</span></div>
        </div>
      </AbsoluteFill>
      {/* 字标 + 课程与团队 */}
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", opacity: fanOut }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: -60 }}>
          <Wordmark f={f} at={tInPlay - 12} />
          <div style={{ fontSize: 34, fontWeight: 600, marginTop: 30, color: C.navy, ...rise(f, tInPlay, 12) }}>Every scene, your call.</div>
          <div style={{ fontSize: 22, marginTop: 8, color: C.ink2, ...rise(f, tInPlay + 4, 12) }}>每一幕，都由你决定</div>
          <div style={{ marginTop: 56, textAlign: "center", ...rise(f, tInPlay + 14, 14) }}>
            <div style={{ fontSize: 22, fontWeight: 600, color: C.ink, letterSpacing: "0.04em" }}>IBA6316 / MDS5370 · Group 6</div>
            <div style={{ fontSize: 19, color: C.ink2, marginTop: 10 }}>{TEAM}</div>
          </div>
        </div>
        <div style={{ position: "absolute", bottom: 34, fontSize: 15, color: "rgba(80,90,110,0.55)" }}>Stories co-created with AI · Sample data</div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
