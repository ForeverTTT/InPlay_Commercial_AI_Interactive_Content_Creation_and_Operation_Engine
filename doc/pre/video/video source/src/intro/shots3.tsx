// 镜头 8–9：像看电影一样进入故事 → 选错了，立刻看到违反的是哪条规定 → 结局
import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { C, Cursor, ease, gen, inOut, lerp, ModuleTag, p, Photo, pressScale, rise, SampleNote, SANS, SERIF, shotT, wordAt } from "./theme";

const Label: React.FC<{ children: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 18, letterSpacing: "0.22em", color: "rgba(255,255,255,0.7)", ...style }}>
    <span style={{ width: 36, height: 1, background: "rgba(255,255,255,0.5)" }} />{children}
  </div>
);
const TopBar: React.FC = () => (
  <>
    <div style={{ position: "absolute", left: 36, top: 34, display: "inline-flex", alignItems: "center", gap: 10, height: 44, padding: "0 18px 0 14px", borderRadius: 999,
      background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.2)", color: "#fff", fontSize: 17 }}>
      <svg width="14" height="14" viewBox="0 0 12 12"><rect x="2" y="2" width="3" height="8" rx="1" fill="#fff" /><rect x="7" y="2" width="3" height="8" rx="1" fill="#fff" /></svg>暂停
    </div>
    <div style={{ position: "absolute", right: 40, top: 44, color: "rgba(255,255,255,0.7)", fontSize: 16 }}>L 回看　·　A 自动</div>
  </>
);
const LINE = "小姑娘，快点帮我把钱转出去，时间很急，真的不能再等了！";
const CHOICES = ["先核验转账信息", "先快速开转账单"];

const Scene: React.FC<{ f: number; typeFrom: number; choicesAt: number; chosen?: number; dim?: number }> = ({ f, typeFrom, choicesAt, chosen, dim = 0 }) => {
  const n = Math.floor(LINE.length * p(f, typeFrom, typeFrom + LINE.length * 1.6));
  return (
    <AbsoluteFill>
      <Photo src={gen("tl_scene01.webp")} style={{ position: "absolute", inset: 0 }} zoom={lerp(1, 1.06, p(f, 0, 300))} />
      <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(10,13,22,0.5) 0%, rgba(10,13,22,0) 16%, rgba(10,13,22,0) 42%, rgba(10,13,22,0.72) 74%, rgba(10,13,22,0.93) 100%)" }} />
      <TopBar />
      <div style={{ position: "absolute", left: 106, bottom: 160, maxWidth: 860, display: "flex", gap: 22, alignItems: "flex-start", opacity: 1 - dim * 0.35 }}>
        <Photo src={gen("tl_char1.webp")} style={{ width: 70, height: 70, borderRadius: "50%", flexShrink: 0, boxShadow: "0 0 0 2.5px rgba(255,255,255,0.6)", marginTop: 6 }} pos="50% 22%" />
        <div>
          <Label style={{ marginBottom: 14 }}>陈桂芳 · 退休教师</Label>
          <div style={{ fontFamily: SERIF, fontSize: 38, lineHeight: 1.6, color: "#fff", fontWeight: 500, textShadow: "0 2px 18px rgba(0,0,0,0.4)" }}>“{LINE.slice(0, n)}{n === LINE.length ? "”" : ""}</div>
        </div>
      </div>
      <div style={{ position: "absolute", right: 106, bottom: 160, width: 600, display: "flex", flexDirection: "column", gap: 14, opacity: 1 - dim * 0.6 }}>
        {CHOICES.map((t, i) => {
          const on = chosen === i;
          return (
            <div key={t} style={{ ...rise(f, choicesAt + i * 6, 12), display: "flex", alignItems: "center", gap: 20, padding: "24px 28px", borderRadius: 20, fontSize: 25, fontWeight: 500,
              background: on ? "#fff" : "rgba(255,255,255,0.09)", color: on ? C.navy : "#fff", border: `1.5px solid ${on ? "#fff" : "rgba(255,255,255,0.18)"}`,
              boxShadow: on ? "0 18px 40px rgba(0,0,0,0.3)" : undefined, opacity: chosen !== undefined && !on ? 0.35 : undefined }}>
              <span style={{ fontSize: 16, opacity: 0.55 }}>0{i + 1}</span><span style={{ flex: 1 }}>{t}</span><span style={{ opacity: on ? 1 : 0.45 }}>→</span>
            </div>
          );
        })}
      </div>
      <AbsoluteFill style={{ background: "rgba(10,13,22,0.45)", opacity: dim }} />
    </AbsoluteFill>
  );
};

// ---------- 镜头 8：标题画面 → 开始 → 场景、对白、选项 ----------
export const S8Play: React.FC = () => {
  const f = useCurrentFrame();
  const n = shotT(8).frames;
  const tLive = wordAt(8, "live", 50), tEvery = wordAt(8, "every", 80);
  const clickStart = tLive - 10;
  const toScene = inOut(p(f, clickStart + 4, clickStart + 16));
  const fadeIn = p(f, 0, 10);
  return (
    <AbsoluteFill style={{ background: "#000", fontFamily: SANS }}>
      <AbsoluteFill style={{ opacity: fadeIn }}>
        {/* 标题画面 */}
        <AbsoluteFill style={{ opacity: 1 - toScene }}>
          <Photo src={gen("tl_scene03.webp")} style={{ position: "absolute", inset: 0 }} zoom={lerp(1.04, 1, p(f, 0, 60))} />
          <AbsoluteFill style={{ background: "linear-gradient(90deg, rgba(10,13,22,0.9) 0%, rgba(10,13,22,0.6) 40%, rgba(10,13,22,0.08) 72%), linear-gradient(0deg, rgba(10,13,22,0.7) 0%, rgba(10,13,22,0) 40%)" }} />
          <div style={{ position: "absolute", left: 106, bottom: 170, width: 900, display: "flex", flexDirection: "column", gap: 24 }}>
            <Label>NOW PLAYING</Label>
            <div style={{ fontFamily: SERIF, fontSize: 96, fontWeight: 700, color: "#fff", letterSpacing: "4px", ...rise(f, 2, 14) }}>柜面大额转账</div>
            <div style={{ fontSize: 26, lineHeight: 1.65, color: "rgba(255,255,255,0.8)", ...rise(f, 8, 14) }}>新入职柜员首次独立上岗，遇到坚持大额转账的激动老人，必须在流程、同理心与诈骗疑云间作出判断。</div>
            <div style={{ fontSize: 19, color: "rgba(255,255,255,0.6)" }}>约 4 分钟　·　3 个结局</div>
            <div style={{ marginTop: 8 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 14, height: 70, padding: "0 38px 0 30px", borderRadius: 999, background: "#fff", color: C.navy, fontSize: 22, fontWeight: 600,
                boxShadow: "0 16px 40px rgba(0,0,0,0.3)", transform: `scale(${pressScale(f, clickStart)})` }}>
                <i style={{ width: 0, height: 0, borderLeft: `14px solid ${C.navy}`, borderTop: "9px solid transparent", borderBottom: "9px solid transparent" }} />开始</span>
            </div>
          </div>
        </AbsoluteFill>
        {/* 场景 */}
        <AbsoluteFill style={{ opacity: toScene }}>
          <Scene f={f} typeFrom={clickStart + 18} choicesAt={tEvery - 4} />
        </AbsoluteFill>
      </AbsoluteFill>
      <Cursor f={f} appear={clickStart - 14} keys={[[clickStart - 14, 520, 980], [clickStart, 230, 905], [tEvery + 10, 230, 905], [n - 8, 1640, 905]]} clicks={[clickStart]} />
      <ModuleTag f={f} en="PLAY" zh="游玩" at={clickStart + 14} out={n - 16} dark />
    </AbsoluteFill>
  );
};

// ---------- 镜头 9：选错 → 判定卡逐字引用制度原文 → 结局 ----------
export const S9Verdict: React.FC = () => {
  const f = useCurrentFrame();
  const n = shotT(9).frames;
  const tBroken = wordAt(9, "broken", 80), tWord = wordAt(9, "word", 110, 0);
  const card = ease(p(f, 10, 22));
  const hl = p(f, tWord - 2, tWord + 16);
  const toEnd = inOut(p(f, n - 30, n - 18));
  const QUOTE = "收款人信息与客户陈述不一致时，应当暂停办理并报告业务主管，不得先行开单。";
  return (
    <AbsoluteFill style={{ background: "#000", fontFamily: SANS }}>
      <Scene f={f + 120} typeFrom={-999} choicesAt={-999} chosen={f >= 4 ? 1 : undefined} dim={p(f, 8, 18)} />
      {/* 纸面判定卡 */}
      <div style={{ position: "absolute", right: 96, bottom: 120, width: 660, padding: "34px 38px 30px", borderRadius: 30, background: C.paper, color: C.ink, boxShadow: "0 40px 100px rgba(0,0,0,0.45)",
        transform: `translateX(${(1 - card) * 760}px)`, display: "flex", flexDirection: "column", gap: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 10, fontSize: 17, fontWeight: 700, letterSpacing: "0.08em", color: "#b06b68", ...rise(f, 18, 8, 10) }}>
            <span style={{ width: 9, height: 9, borderRadius: "50%", background: "#c99390" }} />VIOLATION · 违规</span>
          <span style={{ fontSize: 16, color: C.ink3 }}>你的选择：<b style={{ color: C.ink }}>先快速开转账单</b></span>
        </div>
        <div style={{ ...rise(f, 18, 10, 12) }}>
          <div style={{ fontSize: 16, color: C.ink3 }}>依据　<b style={{ color: C.ink }}>02·01</b> · 大额转账</div>
          <div style={{ fontFamily: SERIF, fontSize: 34, fontWeight: 700, marginTop: 8 }}>核实收款人与用途</div>
          <div style={{ fontSize: 18, lineHeight: 1.75, color: C.ink2, marginTop: 8 }}>办理 5 万元以上转账前，应当核实收款人身份、与客户的关系及资金用途。客户情绪急迫、反复催促，本身就是需要放慢核实的信号。</div>
        </div>
        <div style={{ position: "relative", borderLeft: "3px solid #c99390", paddingLeft: 18, fontFamily: SERIF, fontSize: 24, lineHeight: 1.7, color: "#7d4a48", ...rise(f, Math.min(tBroken, tWord - 8), 8, 10) }}>
          <span style={{ background: `linear-gradient(90deg, #efe3bf ${hl * 100}%, transparent ${hl * 100}%)`, borderRadius: 4, padding: "0 2px" }}>{QUOTE}</span>
        </div>
        <div style={{ fontSize: 14, color: C.ink3, borderTop: "1px solid rgba(22,28,43,0.08)", paddingTop: 12 }}>原文 · 示例银行柜面业务规范 › 大额转账 › 核实收款人与用途 · 第 24 行</div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 14, color: C.ink3 }}>空格 / 回车 继续</span>
          <span style={{ height: 50, padding: "0 30px", borderRadius: 999, background: C.navy, color: "#fff", display: "inline-flex", alignItems: "center", fontSize: 18, fontWeight: 600 }}>继续</span>
        </div>
      </div>
      {/* 结局画面：本故事的好结局（影院式结局页） */}
      <AbsoluteFill style={{ opacity: toEnd }}>
        <Photo src={gen("tl_scene05.webp")} style={{ position: "absolute", inset: 0 }} zoom={lerp(1.06, 1, p(f, n - 30, n))} />
        <AbsoluteFill style={{ background: "linear-gradient(90deg, rgba(10,13,22,0.9) 0%, rgba(10,13,22,0.6) 45%, rgba(10,13,22,0.35) 100%)" }} />
        <div style={{ position: "absolute", left: 106, top: 300, display: "flex", flexDirection: "column", gap: 22, color: "#fff" }}>
          <Label>THE END · Ⅰ / Ⅲ</Label>
          <div style={{ fontFamily: SERIF, fontSize: 104, fontWeight: 700, letterSpacing: "6px" }}>守住五十万</div>
          <span style={{ alignSelf: "flex-start", padding: "6px 16px", borderRadius: 99, background: "rgba(255,255,255,0.14)", color: "#9ed2b9", fontSize: 18, fontWeight: 600 }}>GOOD ENDING · 好结局</span>
          <div style={{ fontSize: 22, color: "rgba(255,255,255,0.75)" }}>你和 <b style={{ color: "#fff" }}>38%</b> 的玩家走到了这里 · 用时 <b style={{ color: "#fff" }}>3:42</b></div>
        </div>
        <div style={{ position: "absolute", right: 96, top: 170, width: 600, padding: "30px 34px", borderRadius: 30, background: C.paper, color: C.ink, boxShadow: "0 40px 100px rgba(0,0,0,0.45)" }}>
          <div style={{ fontSize: 15, color: C.ink3 }}>YOUR CUT · 你的路线</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12, fontSize: 17 }}>
            {["晨间三号窗", "疑点浮现", "主管到场", "守住五十万"].map((t, i, arr) => (
              <span key={t} style={{ padding: "6px 14px", borderRadius: 99, background: i === arr.length - 1 ? "rgba(79,149,120,0.14)" : "rgba(22,28,43,0.05)", color: i === arr.length - 1 ? C.good : C.ink2 }}>{t}{i < arr.length - 1 ? "  ›" : ""}</span>
            ))}
          </div>
          <div style={{ fontSize: 15, color: C.ink3, marginTop: 26 }}>结局图鉴</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 10, marginTop: 12 }}>
            {[["tl_scene05.webp", "守住五十万", true], ["tl_scene07.webp", "钱在心远", false], ["tl_scene06.webp", "转出之后", false]].map(([img, t, on]) => (
              <div key={t as string} style={{ position: "relative", height: 120, borderRadius: 14, overflow: "hidden", border: on ? "none" : "1.5px dashed rgba(22,28,43,0.18)" }}>
                {on ? <><Photo src={gen(img as string)} style={{ position: "absolute", inset: 0 }} /><div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, transparent, rgba(10,13,22,0.8))" }} /><b style={{ position: "absolute", left: 10, bottom: 8, color: "#fff", fontSize: 15 }}>{t as string}</b></>
                  : <span style={{ position: "absolute", left: 10, bottom: 8, fontSize: 13, color: C.ink3 }}>？？？ 还有一条路</span>}
              </div>
            ))}
          </div>
        </div>
      </AbsoluteFill>
      <Cursor f={f} appear={0} hide={12} keys={[[0, 1640, 905], [4, 1640, 905]]} clicks={[3]} />
      <SampleNote dark />
    </AbsoluteFill>
  );
};
