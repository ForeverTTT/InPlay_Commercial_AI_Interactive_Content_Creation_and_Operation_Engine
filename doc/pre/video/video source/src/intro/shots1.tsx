// 镜头 1–4：痛点 → 转折 → 品牌亮相 → 应用场景
import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { AppWindow, C, Cursor, ease, FrameBg, gen, inOut, lerp, LOGO, MainSide, p, Photo, rise, SANS, SERIF, shotT, wordAt } from "./theme";

// ---------- 镜头 1：痛点（一页页内容密集的培训 PPT + 三个印章） ----------
const SW = 1240, SH = 700;
const Bul: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ display: "flex", gap: 14, alignItems: "baseline", fontSize: 23, lineHeight: 1.55, color: "#2b3243", marginTop: 12 }}>
    <span style={{ width: 9, height: 9, borderRadius: 2, background: "#1f4fa8", flexShrink: 0, transform: "translateY(-3px)" }} />{children}
  </div>
);
const SLIDES: { h: string; body: React.ReactNode }[] = [
  { h: "3.1 柜面大额转账的风险识别", body: (
    <div style={{ display: "flex", gap: 40 }}>
      <div style={{ flex: 1.1 }}>
        <Bul>单笔 5 万元以上转账，须核实收款人身份与资金用途</Bul>
        <Bul>客户情绪急迫、反复催促，本身就是风险信号</Bul>
        <Bul>收款账户与客户陈述不一致时，暂停办理并报告主管</Bul>
        <Bul>老年客户、首次向陌生账户汇款，需加强提示</Bul>
      </div>
      <div style={{ flex: 0.9, padding: "16px 20px", borderRadius: 12, background: "#f3f6fb" }}>
        <div style={{ fontSize: 18, color: "#56607a" }}>近一年柜面诈骗类型占比</div>
        {[["冒充亲属", 0.38], ["冒充公检法", 0.24], ["投资理财", 0.21], ["其他", 0.17]].map(([k, v]) => (
          <div key={k as string} style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 14, fontSize: 17, color: "#2b3243" }}>
            <span style={{ width: 100 }}>{k}</span><span style={{ height: 18, width: (v as number) * 360, background: "#4a72c8", borderRadius: 3 }} /><span>{Math.round((v as number) * 100)}%</span>
          </div>
        ))}
      </div>
    </div>) },
  { h: "3.2 办理流程：五步核实", body: (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10 }}>
        {["身份核验", "收款人核实", "询问用途", "风险提示", "主管复核"].map((t, i) => (
          <React.Fragment key={t}>
            <div style={{ flex: 1, padding: "20px 10px", borderRadius: 10, background: i === 1 ? "#1f4fa8" : "#e9eff9", color: i === 1 ? "#fff" : "#1f3566", fontSize: 21, textAlign: "center", fontWeight: 600 }}>{i + 1}. {t}</div>
            {i < 4 && <span style={{ color: "#8a96b0", fontSize: 24 }}>→</span>}
          </React.Fragment>
        ))}
      </div>
      <Bul>第 2 步：通过客户本人联系方式回拨，确认收款人与客户关系</Bul>
      <Bul>第 4 步：书面风险提示须由客户本人签字，留存影像</Bul>
      <Bul>任一步骤存疑，均不得先行开单（违反将纳入考核）</Bul>
    </div>) },
  { h: "3.3 红旗信号清单", body: (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px 40px" }}>
      {["对方要求“马上汇、别告诉家人”", "收款人为远房亲戚，但无法当面联系", "客户边办理边接听陌生来电", "用途说明含糊，前后不一致", "要求拆分成多笔小额转出", "收款账户开户地与客户无关联"].map((t) => <Bul key={t}>⚠ {t}</Bul>)}
    </div>) },
  { h: "3.4 典型案例：冒充亲属汇款", body: (
    <div style={{ display: "flex", gap: 36 }}>
      <div style={{ flex: 1.3, fontSize: 21, lineHeight: 1.75, color: "#2b3243" }}>
        2025 年 3 月，某支行一位退休客户要求向“侄子”转账 50 万元。柜员按流程回拨客户家属，发现对方并不知情，及时冻结流程并联系反诈中心，避免了全部损失。
        <div style={{ marginTop: 14, padding: "12px 18px", borderLeft: "5px solid #1f4fa8", background: "#f3f6fb", fontSize: 20 }}>启示：流程不是阻碍，是保护客户的最后一道防线。</div>
      </div>
      <div style={{ flex: 0.7, borderRadius: 12, background: "#f3f6fb", padding: 18, fontSize: 18, color: "#56607a", lineHeight: 1.9 }}>
        <div style={{ fontWeight: 600, color: "#1f3566" }}>处置时间线</div>09:12 客户到柜<br />09:18 发现账户疑点<br />09:21 回拨家属<br />09:30 联系反诈中心
      </div>
    </div>) },
  { h: "3.5 本章小测（第 4 / 10 题）", body: (
    <div>
      <div style={{ fontSize: 24, color: "#2b3243", lineHeight: 1.6 }}>客户情绪激动、坚持立即向陌生账户转账 50 万元，柜员首先应当：</div>
      {["A. 先开转账单，事后补充核实", "B. 暂停办理，核实收款人并报告主管", "C. 请客户签署风险提示后直接办理", "D. 建议客户改用手机银行自行转账"].map((t, i) => (
        <div key={t} style={{ marginTop: 12, padding: "12px 18px", borderRadius: 10, fontSize: 21, background: i === 1 ? "#e6f2ec" : "#f3f6fb", color: i === 1 ? "#2f6b52" : "#2b3243", border: i === 1 ? "2px solid #7fb39b" : "2px solid transparent" }}>{t}{i === 1 ? "　✓" : ""}</div>
      ))}
    </div>) },
];
const Slide: React.FC<{ i: number; style?: React.CSSProperties }> = ({ i, style }) => (
  <div style={{ position: "absolute", width: SW, height: SH, borderRadius: 18, background: "#fff", boxShadow: "0 30px 80px rgba(40,55,90,0.18)", overflow: "hidden", fontFamily: SANS, ...style }}>
    <div style={{ height: 70, background: "#1f3566", color: "#fff", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 44px", fontSize: 20 }}>
      <span style={{ fontWeight: 600 }}>示例银行 · 员工合规培训</span><span style={{ opacity: 0.75 }}>第 3 章 · 柜面业务与反诈</span>
    </div>
    <div style={{ padding: "30px 44px 0" }}>
      <div style={{ fontSize: 36, fontWeight: 700, color: "#1f3566" }}>{SLIDES[i].h}</div>
      <div style={{ height: 3, width: 90, background: "#c9a35b", margin: "14px 0 18px" }} />
      {SLIDES[i].body}
    </div>
    <div style={{ position: "absolute", left: 44, right: 44, bottom: 18, display: "flex", justifyContent: "space-between", fontSize: 15, color: "#9aa3b5" }}><span>内部资料 · 仅供培训使用</span><span>{37 + i} / 52</span></div>
  </div>
);
const Stamp: React.FC<{ f: number; at: number; text: string; x: number; y: number; rot: number }> = ({ f, at, text, x, y, rot }) => {
  const t = p(f, at, at + 6);
  const s = t < 1 ? lerp(1.6, 1, ease(t)) : 1;
  return (
    <div style={{ position: "absolute", zIndex: 30, left: x, top: y, opacity: t, transform: `rotate(${rot}deg) scale(${s})`, padding: "10px 26px", borderRadius: 14,
      border: "4px solid rgba(122,131,150,0.85)", color: "rgba(90,100,120,0.9)", fontSize: 40, fontWeight: 700, letterSpacing: "0.12em", background: "rgba(255,255,255,0.5)", fontFamily: SANS }}>
      {text}
    </div>
  );
};
export const S1Pain: React.FC = () => {
  const f = useCurrentFrame();
  const n = shotT(1).frames;
  const flipEvery = 15;
  const dim = p(f, n - 26, n);
  return (
    <FrameBg>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", filter: `blur(${dim * 6}px)`, opacity: 1 - dim * 0.45 }}>
        <div style={{ position: "relative", width: SW, height: SH, transform: "scale(0.98)" }}>
          {[4, 3, 2, 1, 0].map((i) => {
            const flipAt = 10 + i * flipEvery;
            const t = inOut(p(f, flipAt, flipAt + 12));
            const shown = f < flipAt + 12 || i === 4;
            return shown ? <Slide key={i} i={i} style={{ left: 0, top: 0, transform: `translateX(${i === 4 ? 0 : -t * 1200}px) rotate(${i === 4 ? 0 : -t * 8}deg)`, opacity: i === 4 ? 1 : 1 - t * 0.6, zIndex: 10 - i }} /> : null;
          })}
          <div style={{ position: "absolute", left: 0, right: 0, bottom: -44, height: 10, borderRadius: 99, background: "rgba(255,255,255,0.6)" }}>
            <div style={{ height: "100%", width: `${lerp(40, 100, p(f, 0, wordAt(1, "passed", 120)))}%`, borderRadius: 99, background: "#a7b2c6" }} />
          </div>
          <Stamp f={f} at={wordAt(1, "read", 90)} text="READ ✓" x={880} y={-56} rot={-8} />
          <Stamp f={f} at={wordAt(1, "signed", 110)} text="SIGNED ✓" x={-110} y={300} rot={6} />
          <Stamp f={f} at={wordAt(1, "passed", 130)} text="PASSED 100%" x={830} y={560} rot={-4} />
        </div>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: "rgba(20,27,45,0.35)", opacity: dim }} />
    </FrameBg>
  );
};

// ---------- 镜头 2：转折（PPT 裂开，露出影院式游玩画面） ----------
export const S2Turn: React.FC = () => {
  const f = useCurrentFrame();
  const open = inOut(p(f, 4, 22));
  const hover = 70;
  return (
    <AbsoluteFill style={{ background: C.dark, fontFamily: SANS }}>
      <Photo src={gen("tl_scene00.webp")} style={{ position: "absolute", inset: 0 }} zoom={lerp(1.08, 1.0, p(f, 0, 105))} />
      <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(10,13,22,0.5) 0%, rgba(10,13,22,0) 18%, rgba(10,13,22,0) 45%, rgba(10,13,22,0.75) 76%, rgba(10,13,22,0.94) 100%)" }} />
      <div style={{ position: "absolute", left: 110, bottom: 150, maxWidth: 900, ...rise(f, 26, 14) }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, color: "rgba(255,255,255,0.7)", fontSize: 18, letterSpacing: "0.22em", marginBottom: 16 }}>
          <span style={{ width: 36, height: 1, background: "rgba(255,255,255,0.5)" }} />陈桂芳 · 退休教师
        </div>
        <div style={{ fontFamily: SERIF, fontSize: 40, lineHeight: 1.6, color: "#fff", fontWeight: 500, textShadow: "0 2px 18px rgba(0,0,0,0.4)" }}>
          “就是我远房亲戚！情况很急，我得马上汇钱，别再拖了！”
        </div>
      </div>
      <div style={{ position: "absolute", right: 110, bottom: 150, width: 560, display: "flex", flexDirection: "column", gap: 14 }}>
        {["立刻请主管到窗", "先独自追问线索"].map((t, i) => {
          const on = i === 0 && f >= hover;
          return (
            <div key={t} style={{ ...rise(f, 40 + i * 6, 12), display: "flex", alignItems: "center", gap: 20, padding: "22px 26px", borderRadius: 20, fontSize: 24, fontWeight: 500,
              background: on ? "#fff" : "rgba(255,255,255,0.09)", color: on ? C.navy : "#fff", border: `1.5px solid ${on ? "#fff" : "rgba(255,255,255,0.18)"}`, backdropFilter: "blur(14px)",
              boxShadow: on ? "0 18px 40px rgba(0,0,0,0.3)" : undefined }}>
              <span style={{ fontSize: 16, opacity: 0.55 }}>0{i + 1}</span><span style={{ flex: 1 }}>{t}</span><span style={{ opacity: on ? 1 : 0.45 }}>→</span>
            </div>
          );
        })}
      </div>
      <Cursor f={f} appear={52} keys={[[52, 1500, 980], [hover, 1640, 862]]} />
      {/* PPT 从中间裂开 */}
      {open < 1 && (
        <>
          <AbsoluteFill style={{ background: "#d3d8e1", clipPath: "inset(0 50% 0 0)", transform: `translateX(${-open * 980}px)`, filter: "blur(5px) brightness(0.72)" }} />
          <AbsoluteFill style={{ background: "#d3d8e1", clipPath: "inset(0 0 0 50%)", transform: `translateX(${open * 980}px)`, filter: "blur(5px) brightness(0.72)" }} />
        </>
      )}
      {/* 宽银幕遮幅 */}
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: lerp(140, 0, p(f, 10, 34)), background: "#000" }} />
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: lerp(140, 0, p(f, 10, 34)), background: "#000" }} />
    </AbsoluteFill>
  );
};

// ---------- 镜头 3：品牌亮相（首页首屏） ----------
const Reel: React.FC<{ src: string; label: string; title: string; style: React.CSSProperties; w: number; h: number }> = ({ src, label, title, style, w, h }) => (
  <div style={{ position: "relative", width: w, height: h, borderRadius: 28, overflow: "hidden", flexShrink: 0, boxShadow: "0 28px 60px rgba(20,27,45,0.28), 0 0 0 1.5px rgba(255,255,255,0.6)", ...style }}>
    <Photo src={src} style={{ position: "absolute", inset: 0 }} />
    <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: "60px 22px 18px", background: "linear-gradient(180deg, transparent, rgba(14,19,32,0.84))", color: "#fff" }}>
      <div style={{ fontSize: 14, opacity: 0.75 }}>{label}</div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: 4 }}><b style={{ fontSize: 24, fontWeight: 600 }}>{title}</b><span style={{ fontSize: 15, opacity: 0.85 }}>PLAY ›</span></div>
    </div>
  </div>
);
export const Wordmark: React.FC<{ f: number; at: number; scale?: number; color?: string }> = ({ f, at, scale = 1, color = C.navy }) => {
  const letters = ["I", "n"].map((ch, i) => <span key={i} style={{ display: "inline-block", ...rise(f, at + i * 3, 10, 30) }}>{ch}</span>);
  const play = ["P", "l", "a", "y"].map((ch, i) => <span key={i} style={{ display: "inline-block", ...rise(f, at + 6 + i * 3, 10, 30) }}>{ch}</span>);
  return (
    <div style={{ display: "flex", alignItems: "flex-end", color, lineHeight: 0.82, transform: `scale(${scale})`, transformOrigin: "left bottom" }}>
      <span style={{ fontFamily: SANS, fontWeight: 700, fontSize: 154, letterSpacing: "-9px" }}>{letters}</span>
      <span style={{ fontFamily: LOGO, fontStyle: "italic", fontWeight: 500, fontSize: 178, letterSpacing: "-3px", marginLeft: 6 }}>{play}</span>
      <i style={{ width: 0, height: 0, borderLeft: `28px solid ${color}`, borderTop: "18px solid transparent", borderBottom: "18px solid transparent", margin: "0 0 24px 16px", ...rise(f, at + 18, 10, 0) }} />
    </div>
  );
};
export const S3Brand: React.FC = () => {
  const f = useCurrentFrame();
  const z = lerp(1.06, 1, ease(p(f, 0, 30)));
  const fly = (i: number) => { const t = ease(p(f, 12 + i * 5, 34 + i * 5)); return { opacity: t, y: (1 - t) * 120 }; };
  const lift = ease(p(f, 70, 92));
  return (
    <FrameBg>
      <div style={{ position: "absolute", inset: 0, transform: `scale(${z})` }}>
        <AppWindow side={<MainSide active="discover" />}>
          <div style={{ position: "absolute", inset: "34px 38px", display: "flex", flexDirection: "column", gap: 22 }}>
            <div style={{ fontSize: 17, color: C.ink3 }}>InPlay / <b style={{ color: C.ink, fontWeight: 500 }}>发现</b></div>
            <div style={{ position: "relative", flex: 1, borderRadius: 30, overflow: "hidden", border: "1.5px solid rgba(255,255,255,0.9)",
              background: "linear-gradient(180deg, rgba(255,255,255,0.78), rgba(255,255,255,0.5))", boxShadow: "0 14px 40px rgba(40,55,90,0.1)" }}>
              <Photo src={gen("tl_scene01.webp")} style={{ position: "absolute", inset: -60, filter: "blur(60px) saturate(1.1)", opacity: 0.55 }} />
              <div style={{ position: "absolute", inset: 0, background: "linear-gradient(90deg, rgba(238,241,246,0.98) 30%, rgba(238,241,246,0.5) 60%, rgba(238,241,246,0.05))" }} />
              <div style={{ position: "absolute", left: 70, top: 150, display: "flex", flexDirection: "column", gap: 20 }}>
                <div style={{ fontSize: 18, color: C.ink3, ...rise(f, 4, 10) }}>Interactive Story Studio</div>
                <Wordmark f={f} at={6} />
                <div style={{ fontSize: 40, fontWeight: 600, ...rise(f, 30, 12) }}>每一幕，都由你决定</div>
                <div style={{ fontSize: 26, color: C.ink2, ...rise(f, wordAt(3, "ainative", 50) - 2, 12) }}>The AI-native studio for interactive stories</div>
                <div style={{ display: "flex", gap: 14, marginTop: 10, ...rise(f, 46, 12) }}>
                  <span style={{ height: 62, padding: "0 30px", borderRadius: 18, background: C.navy, color: "#fff", display: "inline-flex", alignItems: "center", gap: 14, fontSize: 21, fontWeight: 600 }}>
                    开始创作 <span style={{ fontSize: 13, padding: "3px 8px", borderRadius: 7, background: "rgba(255,255,255,0.16)" }}>CREATE</span></span>
                  <span style={{ height: 62, padding: "0 26px", borderRadius: 16, background: "rgba(255,255,255,0.75)", border: "1.5px solid #fff", display: "inline-flex", alignItems: "center", fontSize: 21, fontWeight: 500 }}>看看本周精选</span>
                </div>
              </div>
              <div style={{ position: "absolute", right: 40, top: 0, bottom: 0, width: 760, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Reel src={gen("arrival_cover.webp")} label="REEL 01 · 留学" title="钥匙未至" w={286} h={462}
                  style={{ marginRight: -60, zIndex: 1, opacity: fly(0).opacity, transform: `translateY(${fly(0).y + 26}px) rotate(-7deg)` }} />
                <Reel src={gen("tl_scene01.webp")} label="REEL 02 · 企业合规" title="柜面大额转账" w={318} h={514}
                  style={{ zIndex: 3, opacity: fly(1).opacity, transform: `translateY(${fly(1).y - 16 - lift * 26}px) scale(${1 + lift * 0.06})` }} />
                <Reel src={gen("tour_cover.webp")} label="REEL 03 · 文旅" title="茶铺寻踪" w={286} h={462}
                  style={{ marginLeft: -60, zIndex: 2, opacity: fly(2).opacity, transform: `translateY(${fly(2).y + 26}px) rotate(7deg)` }} />
              </div>
            </div>
          </div>
        </AppWindow>
      </div>
    </FrameBg>
  );
};

// ---------- 镜头 4：应用场景（主打合规，另外三个快速带过） ----------
const CHIPS = ["企业培训", "留学与新生", "文旅导览", "品牌宣传"];
export const S4Scenes: React.FC = () => {
  const f = useCurrentFrame();
  const n = shotT(4).frames;
  const tOn = wordAt(4, "onboarding", 70), tCity = wordAt(4, "city", 95), tBrand = wordAt(4, "brand", 120);
  const end = n - 22;
  const main = 1 - p(f, tOn - 6, tOn + 6);
  const conv = ease(p(f, end, end + 16));
  const cards = [
    { at: tOn, src: gen("arrival_cover.webp"), en: "Onboarding", zh: "入职与新生" },
    { at: tCity, src: gen("tour_still.webp"), en: "City tours", zh: "文旅导览" },
    { at: tBrand, src: gen("tour_cover.webp"), en: "Brand stories", zh: "品牌故事" },
  ];
  return (
    <AbsoluteFill style={{ background: C.dark, fontFamily: SANS }}>
      {/* 主打：企业合规培训，整屏 */}
      <div style={{ position: "absolute", inset: 0, opacity: Math.max(main, 0.0) * (1 - conv) + (1 - main) * 0.35 * (1 - conv) }}>
        <Photo src={gen("tl_scene03.webp")} style={{ position: "absolute", inset: 0 }} zoom={lerp(1.0, 1.08, p(f, 0, n))} />
        <AbsoluteFill style={{ background: "linear-gradient(90deg, rgba(10,13,22,0.85) 0%, rgba(10,13,22,0.35) 50%, rgba(10,13,22,0.1))" }} />
        <div style={{ position: "absolute", left: 120, top: 330, color: "#fff", opacity: main, ...{ transform: `translateX(${(1 - ease(p(f, 2, 16))) * -40}px)` } }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 12, padding: "10px 22px", borderRadius: 999, background: "#fff", color: C.navy, fontSize: 24, fontWeight: 600 }}>
            <span style={{ width: 10, height: 10, borderRadius: "50%", background: C.navy }} />Compliance training
          </div>
          <div style={{ fontFamily: SERIF, fontSize: 92, fontWeight: 700, marginTop: 26, letterSpacing: "4px" }}>企业合规培训</div>
          <div style={{ fontSize: 26, marginTop: 16, color: "rgba(255,255,255,0.78)" }}>柜面反诈 · 大额转账核实 · 礼品与招待 · 利益冲突</div>
        </div>
      </div>
      {/* 另外三个场景：小卡片依次滑入 */}
      <div style={{ position: "absolute", left: 0, right: 0, top: 250, display: "flex", justifyContent: "center", gap: 36, opacity: 1 - conv * 0.0 }}>
        {cards.map((c, i) => {
          const t = ease(p(f, c.at - 4, c.at + 8));
          const toChip = conv;
          return (
            <div key={c.en} style={{ width: 470, opacity: t * Math.max(0, 1 - toChip * 1.8), transform: `translateX(${(1 - t) * 260}px) translateY(${toChip * 260}px) scale(${1 - toChip * 0.6})` }}>
              <Photo src={c.src} style={{ height: 300, borderRadius: 26, boxShadow: "0 30px 70px rgba(0,0,0,0.45)" }} />
              <div style={{ marginTop: 18, color: "#fff", display: "flex", alignItems: "baseline", gap: 14 }}><b style={{ fontSize: 34 }}>{c.en}</b><span style={{ fontSize: 22, opacity: 0.7 }}>{c.zh}</span></div>
            </div>
          );
        })}
      </div>
      {/* 收拢成首页的四个用途胶囊，企业培训点亮 */}
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", opacity: conv }}>
        <div style={{ display: "flex", gap: 18, transform: `scale(${lerp(0.8, 1, conv)})` }}>
          {CHIPS.map((c, i) => (
            <span key={c} style={{ height: 76, padding: "0 34px", borderRadius: 999, display: "inline-flex", alignItems: "center", fontSize: 30, fontWeight: i === 0 ? 600 : 400,
              background: i === 0 ? "#fff" : "rgba(255,255,255,0.1)", color: i === 0 ? C.navy : "rgba(255,255,255,0.85)", border: "1.5px solid rgba(255,255,255,0.3)" }}>{c}</span>
          ))}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
