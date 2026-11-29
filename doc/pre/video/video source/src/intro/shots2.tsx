// 镜头 5–7：一句开场 + 引入制度 + 角色生成 → 故事地图按幕展开 + 场景图揭开 → 修改与试玩
import React from "react";
import { useCurrentFrame } from "remotion";
import { AiRing, AppWindow, Brand, C, Cursor, ease, FrameBg, Fluid, gen, inOut, lerp, MainSide, ModuleTag, p, Photo, pressScale, rise, SampleNote, shotT, SideLabel, wordAt } from "./theme";

const IDEA = "一个新入职的银行柜员，第一次独自接待一位情绪激动、坚持要大额转账的老人……";
export const CAST = [
  { img: "tl_char0.webp", name: "林亦珊", role: "银行柜员" },
  { img: "tl_char1.webp", name: "陈桂芳", role: "退休教师" },
  { img: "tl_char2.webp", name: "李昭", role: "业务主管" },
  { img: "tl_char3.webp", name: "刘沛然", role: "反诈中心联络员" },
];

const Check: React.FC<{ state: "todo" | "active" | "done"; label: string; spin: number }> = ({ state, label, spin }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 24, color: state === "todo" ? C.ink4 : C.ink }}>
    {state === "done" ? <span style={{ width: 30, height: 30, borderRadius: "50%", background: "rgba(79,149,120,0.14)", color: C.good, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 18, fontWeight: 700 }}>✓</span>
      : state === "active" ? <span style={{ width: 30, height: 30, display: "inline-flex", alignItems: "center", justifyContent: "center" }}><Fluid size={20} spin={spin} /></span>
        : <span style={{ width: 30, height: 30, borderRadius: "50%", border: "2px solid #d4dae4" }} />}
    <span style={{ fontWeight: state === "active" ? 600 : 400 }}>{label}</span>
  </div>
);

// ---------- 镜头 5：一句开场 + 引入知识库 + 角色生成（人物图直接发牌） ----------
export const S5Create: React.FC = () => {
  const f = useCurrentFrame();
  const tAttach = wordAt(5, "attach", 44), tPol = wordAt(5, "policies", 58), tAI = wordAt(5, "ai", 74);
  const tReads = wordAt(5, "reads", 80), tBrief = wordAt(5, "brief", 120), tCasts = wordAt(5, "casts", 150), tPort = wordAt(5, "portraits", 190);
  const typed = Math.floor(IDEA.length * p(f, 8, tAttach - 6));
  const adv = ease(p(f, tAttach - 4, tAttach + 8));
  const clickAt = tAI - 6;
  const swap = inOut(p(f, tAI, tAI + 12));
  const spin = f * 3;
  const steps: { label: string; done: number }[] = [
    { label: "读懂你的想法", done: tReads + 10 },
    { label: "写好故事设定", done: tBrief + 4 },
    { label: "设计角色和头像", done: tPort + 14 },
    { label: "搭建故事线", done: 1e9 },
  ];
  const stateOf = (i: number) => (f >= steps[i].done ? "done" : i === 0 || f >= steps[i - 1].done ? "active" : "todo") as "todo" | "active" | "done";
  return (
    <FrameBg>
      <AppWindow side={<MainSide active="create" />}>
        <ModuleTag f={f} en="STORY DESIGN" zh="故事设计" at={2} out={shotT(5).frames} />
        <div style={{ position: "absolute", left: 60, top: 140, right: 60 }}>
          <div style={{ fontSize: 17, color: C.ink3 }}>THE WRITERS&apos; ROOM</div>
          <div style={{ fontSize: 34, fontWeight: 600, marginTop: 6 }}>从一句话，到一部可以玩的故事</div>
        </div>
        {/* 输入面板 */}
        <div style={{ position: "absolute", left: 60, right: 60, top: 250, opacity: 1 - swap, transform: `translateY(${-swap * 30}px) scale(${1 - swap * 0.03})` }}>
          <AiRing inner={{ padding: "32px 36px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
              <Fluid size={58} spin={spin} />
              <div><div style={{ fontSize: 24, fontWeight: 600 }}>你的开场</div><div style={{ fontSize: 15, color: C.ink3 }}>OPENING LINE</div></div>
              <span style={{ marginLeft: "auto", fontSize: 17, color: C.ink3 }}>{typed} / 500</span>
            </div>
            <div style={{ marginTop: 22, minHeight: 120, padding: "20px 24px", borderRadius: 22, background: "rgba(22,28,43,0.035)", border: `1.5px solid ${C.line}`, fontSize: 27, lineHeight: 1.65 }}>
              {IDEA.slice(0, typed)}<span style={{ display: "inline-block", width: 3, height: 30, background: C.blue, marginLeft: 3, verticalAlign: -5, opacity: Math.floor(f / 8) % 2 ? 1 : 0.2 }} />
            </div>
            <div style={{ marginTop: 20, overflow: "hidden", height: lerp(56, 286, adv), borderTop: `1.5px solid ${C.line}` }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", height: 56, fontSize: 20, fontWeight: 500 }}>
                <span>高级设置</span><span style={{ fontSize: 16, color: C.ink3 }}>角色数、时长、画风、故事规模、知识库 {adv > 0.5 ? "⌃" : "⌄"}</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                <div style={{ padding: 18, borderRadius: 18, background: "rgba(22,28,43,0.035)", fontSize: 18, color: C.ink2, lineHeight: 2 }}>
                  <div style={{ fontSize: 14, color: C.ink3 }}>CAST · 角色与风格</div>角色数量　3 – 5 个<br />画风　电影感写实插画
                </div>
                <div style={{ padding: 18, borderRadius: 18, background: "rgba(22,28,43,0.035)" }}>
                  <div style={{ fontSize: 14, color: C.ink3 }}>KNOWLEDGE · 引入知识库（企业培训）</div>
                  <div style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 14, padding: "14px 16px", borderRadius: 16, background: "#fff", border: f >= tPol ? `2px solid ${C.navy}` : "1.5px solid #fff", fontSize: 19 }}>
                    <span style={{ width: 26, height: 26, borderRadius: 8, background: f >= tPol ? C.navy : "#fff", border: `2px solid ${f >= tPol ? C.navy : "#c9cfda"}`, color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 15, transform: `scale(${pressScale(f, tPol)})` }}>{f >= tPol ? "✓" : ""}</span>
                    <b style={{ fontWeight: 600 }}>示例银行柜面业务规范</b><span style={{ marginLeft: "auto", fontSize: 15, color: C.ink3 }}>16 个知识点</span>
                  </div>
                </div>
              </div>
            </div>
            <div style={{ marginTop: 18, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 17, color: C.ink3 }}>约 5 分钟可以试玩</span>
              <span style={{ height: 62, padding: "0 30px", borderRadius: 18, background: C.navy, color: "#fff", display: "inline-flex", alignItems: "center", gap: 14, fontSize: 21, fontWeight: 600, transform: `scale(${pressScale(f, clickAt)})` }}>
                开始创作 <span style={{ fontSize: 13, padding: "3px 8px", borderRadius: 7, background: "rgba(255,255,255,0.16)" }}>CTRL ENTER</span></span>
            </div>
          </AiRing>
        </div>
        {/* 生成中：左边流体球和清单，右边真实人物头像一张张发牌 */}
        <div style={{ position: "absolute", left: 60, right: 60, top: 250, bottom: 150, opacity: swap, transform: `translateY(${(1 - swap) * 30}px)`, display: "flex", gap: 34 }}>
          <div style={{ width: 430, borderRadius: 30, padding: "40px 36px", background: "rgba(255,255,255,0.88)", border: "1.5px solid #fff", boxShadow: "0 14px 40px rgba(40,55,90,0.1)", display: "flex", flexDirection: "column", gap: 26 }}>
            <div style={{ display: "flex", justifyContent: "center", paddingTop: 6 }}><Fluid size={150} spin={spin * 1.4} /></div>
            <div style={{ textAlign: "center", fontSize: 28, fontWeight: 600 }}>{f < tCasts ? "正在读懂你的想法" : "角色正在登场"}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>{steps.map((s, i) => <Check key={s.label} label={s.label} state={stateOf(i)} spin={spin} />)}</div>
          </div>
          <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 18 }}>
            {CAST.map((c, i) => {
              const at = tCasts + i * 6;
              const t = ease(p(f, at, at + 10));
              return (
                <div key={c.name} style={{ flex: 1, opacity: t, transform: `translateX(${(1 - t) * 220}px) rotate(${(1 - t) * 6}deg)`, borderRadius: 26, padding: 9, background: "rgba(255,255,255,0.9)", border: "1.5px solid #fff", boxShadow: "0 18px 40px rgba(40,55,90,0.14)" }}>
                  <Photo src={gen(c.img)} style={{ height: 360, borderRadius: 19 }} pos="50% 25%" />
                  <div style={{ padding: "12px 8px 6px" }}><div style={{ fontSize: 22, fontWeight: 600 }}>{c.name}</div><div style={{ fontSize: 15, color: C.ink3, marginTop: 2 }}>{c.role}</div></div>
                </div>
              );
            })}
          </div>
        </div>
        <Cursor f={f} appear={tAttach - 14} hide={tAI + 6}
          keys={[[tAttach - 14, 1100, 760], [tAttach - 6, 1460, 560], [tPol - 8, 1460, 560], [tPol, 1160, 724], [clickAt - 10, 1160, 724], [clickAt, 1430, 846]]}
          clicks={[tAttach - 6, tPol, clickAt]} />
        <SampleNote />
      </AppWindow>
    </FrameBg>
  );
};

// ---------- 故事地图（镜头 6、7 共用） ----------
type MNode = { k: string; t: string; img: string; x: number; y: number; act: 0 | 1 | 2 | 3; end?: "GOOD" | "OPEN" | "BAD"; start?: boolean };
export const NODES: MNode[] = [
  { k: "a1", t: "晨间三号窗", img: "tl_scene01.webp", x: 50, y: 380, act: 0, start: true },
  { k: "a2", t: "疑点浮现", img: "tl_scene00.webp", x: 300, y: 200, act: 0 },
  { k: "b1", t: "核实分岔", img: "tl_scene02.webp", x: 585, y: 110, act: 1 },
  { k: "b2", t: "主管到场", img: "tl_scene03.webp", x: 585, y: 380, act: 1 },
  { k: "b3", t: "匆忙开单", img: "tl_scene04.webp", x: 585, y: 650, act: 1 },
  { k: "c1", t: "最后十分钟", img: "tl_scene08.webp", x: 895, y: 520, act: 2 },
  { k: "d1", t: "守住五十万", img: "tl_scene05.webp", x: 1205, y: 150, act: 3, end: "GOOD" },
  { k: "d2", t: "钱在心远", img: "tl_scene07.webp", x: 1205, y: 420, act: 3, end: "OPEN" },
  { k: "d3", t: "转出之后", img: "tl_scene06.webp", x: 1205, y: 690, act: 3, end: "BAD" },
];
const EDGES: [string, string][] = [
  ["a1", "a2"], ["a1", "b3"], ["a2", "b2"], ["a2", "b1"], ["b3", "c1"], ["b3", "d3"],
  ["b2", "c1"], ["b2", "d2"], ["b2", "d1"], ["b1", "c1"], ["b1", "d1"], ["b1", "d2"],
  ["c1", "d1"], ["c1", "d2"], ["c1", "d3"],
];
const NW = 240, NH = 136;
const ACTS = [{ en: "ACT I", zh: "第一幕", x: 20, w: 540 }, { en: "ACT II", zh: "第二幕", x: 560, w: 290 }, { en: "ACT III", zh: "第三幕", x: 870, w: 290 }, { en: "FINALE", zh: "终幕", x: 1180, w: 290 }];
const END_TONE = { GOOD: "#9ed2b9", OPEN: "#b9c7f0", BAD: "#f0b4b1" };

export const StoryMap: React.FC<{ f: number; actAt: number[]; imgAt: (i: number) => number; sel?: string }> = ({ f, actAt, imgAt, sel }) => {
  const byK = Object.fromEntries(NODES.map((n) => [n.k, n]));
  const nodeAt = (n: MNode) => actAt[n.act] + (NODES.filter((m) => m.act === n.act).indexOf(n)) * 3;
  return (
    <div style={{ position: "absolute", inset: 0 }}>
      {ACTS.map((a, i) => {
        const t = ease(p(f, actAt[i] - 8, actAt[i] + 4));
        return (
          <div key={a.en} style={{ position: "absolute", left: a.x, top: 60, width: a.w, height: 850, borderRadius: 28, opacity: t,
            background: "linear-gradient(180deg, rgba(255,255,255,0.55), rgba(255,255,255,0.18))", border: "1.5px solid rgba(255,255,255,0.75)" }}>
            <div style={{ padding: "20px 24px", fontSize: 16, color: C.ink2, fontWeight: 500 }}>{a.en}<span style={{ marginLeft: 10, color: C.ink3, fontWeight: 400 }}>{a.zh}</span></div>
          </div>
        );
      })}
      <svg width={1440} height={980} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
        <defs><linearGradient id="eg" x1="0" x2="1"><stop offset="0" stopColor="#8fa6d8" /><stop offset="1" stopColor="#c3cfe8" /></linearGradient></defs>
        {EDGES.map(([a, b], i) => {
          const A = byK[a], B = byK[b];
          const start = Math.max(nodeAt(A), nodeAt(B)) + 2;
          const t = p(f, start, start + 9);
          if (t <= 0) return null;
          const x1 = A.x + NW, y1 = A.y + NH / 2, x2 = B.x, y2 = B.y + NH / 2, mx = (x1 + x2) / 2;
          const d = Math.abs(A.x - B.x) < 40 ? `M${A.x + NW / 2},${A.y + NH} C${A.x + NW / 2},${A.y + NH + 60} ${B.x + NW / 2},${B.y - 60} ${B.x + NW / 2},${B.y}` : `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
          const hot = sel && (a === sel || b === sel);
          return <path key={i} d={d} fill="none" stroke={hot ? C.navy : "url(#eg)"} strokeWidth={hot ? 3.2 : 2.4} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - t} strokeLinecap="round" />;
        })}
      </svg>
      {NODES.map((n, i) => {
        const t = ease(p(f, nodeAt(n), nodeAt(n) + 8));
        const wipe = ease(p(f, imgAt(i), imgAt(i) + 8));
        const on = sel === n.k;
        return (
          <div key={n.k} style={{ position: "absolute", left: n.x, top: n.y, width: NW, height: NH, borderRadius: 18, overflow: "hidden", opacity: t, transform: `scale(${lerp(0.88, 1, t)})`,
            background: "rgba(255,255,255,0.95)", boxShadow: on ? `0 0 0 3.5px ${C.navy}, 0 16px 34px rgba(20,27,45,0.3)` : "0 10px 24px rgba(20,27,45,0.16), 0 0 0 1.5px rgba(255,255,255,0.9)" }}>
            {/* 场景图：光带从左到右擦开，图片始终清晰 */}
            <div style={{ position: "absolute", inset: 0, clipPath: `inset(0 ${(1 - wipe) * 100}% 0 0)` }}>
              <Photo src={gen(n.img)} style={{ position: "absolute", inset: 0 }} />
              <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(20,27,45,0.18) 0%, rgba(20,27,45,0.02) 35%, rgba(20,27,45,0.82))" }} />
            </div>
            {wipe > 0 && wipe < 1 && <div style={{ position: "absolute", top: 0, bottom: 0, left: `${wipe * 100}%`, width: 28, marginLeft: -14, background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.85), transparent)" }} />}
            <div style={{ position: "absolute", inset: 0, padding: "12px 14px", display: "flex", flexDirection: "column", justifyContent: "space-between", color: wipe > 0.5 ? "#fff" : C.ink }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, opacity: 0.8 }}>
                <span>SC.{String(i + 1).padStart(2, "0")} · {ACTS[n.act].en}</span>
                {n.end && <span style={{ padding: "1px 8px", borderRadius: 99, fontWeight: 600, background: wipe > 0.5 ? "rgba(255,255,255,0.22)" : "rgba(22,28,43,0.06)", color: wipe > 0.5 ? END_TONE[n.end] : C.ink2 }}>{n.end}</span>}
              </div>
              <div style={{ fontSize: 23, fontWeight: 600 }}>{n.t}</div>
            </div>
          </div>
        );
      })}
      {NODES.filter((n) => n.start).map((n) => (
        <span key="start" style={{ position: "absolute", left: n.x - 40, top: n.y + NH / 2 - 14, width: 28, height: 28, borderRadius: "50%", background: C.navy, color: "#fff", fontSize: 14, fontWeight: 600,
          display: "inline-flex", alignItems: "center", justifyContent: "center", opacity: p(f, actAt[0], actAt[0] + 8) }}>序</span>
      ))}
    </div>
  );
};

const StudioSide: React.FC<{ f: number; step: number; doneAt?: number[]; clickPlay?: number }> = ({ f, step, doneAt = [], clickPlay }) => {
  const steps = ["角色", "故事线", "画面", "试玩与发布"];
  return (
    <>
      <Brand />
      <div style={{ padding: 18, borderRadius: 22, background: "rgba(255,255,255,0.75)", border: "1.5px solid #fff", marginBottom: 10 }}>
        <div style={{ fontSize: 21, fontWeight: 600 }}>柜面大额转账</div>
        <div style={{ fontSize: 15, color: C.ink3, lineHeight: 1.5, marginTop: 6 }}>新入职柜员首次独立上岗，遇到坚持大额转账的激动老人……</div>
        <div style={{ marginTop: 10, display: "flex", gap: 8 }}><span style={{ fontSize: 13, padding: "2px 10px", borderRadius: 99, background: "rgba(22,28,43,0.05)", color: C.ink2 }}>V1 · SAVED</span></div>
      </div>
      <SideLabel>创作步骤</SideLabel>
      {steps.map((s, i) => {
        const done = i < step || (doneAt[i] !== undefined && f >= doneAt[i]);
        const on = !done && (i === step || (doneAt[i - 1] !== undefined && f >= doneAt[i - 1] && i === doneAt.length));
        return (
          <div key={s} style={{ display: "flex", alignItems: "center", gap: 14, height: 54, padding: "0 16px", borderRadius: 18, fontSize: 18,
            background: on ? "#fff" : "transparent", fontWeight: on ? 600 : 400, color: done || on ? C.ink : C.ink3, boxShadow: on ? "0 2px 12px rgba(40,55,90,0.08)" : undefined }}>
            <span style={{ width: 28, height: 28, borderRadius: "50%", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700,
              background: done ? "rgba(79,149,120,0.14)" : on ? C.navy : "rgba(22,28,43,0.05)", color: done ? C.good : on ? "#fff" : C.ink3,
              transform: `scale(${doneAt[i] !== undefined ? pressScale(f, doneAt[i]) : 1})` }}>{done ? "✓" : ["Ⅰ", "Ⅱ", "Ⅲ", "Ⅳ"][i]}</span>{s}
          </div>
        );
      })}
      <div style={{ marginTop: "auto", display: "flex", gap: 10 }}>
        <span style={{ flex: 1, height: 54, borderRadius: 16, background: "rgba(255,255,255,0.78)", border: "1.5px solid #fff", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 18, fontWeight: 500,
          transform: `scale(${clickPlay !== undefined ? pressScale(f, clickPlay) : 1})` }}>试玩</span>
        <span style={{ flex: 1, height: 54, borderRadius: 16, background: C.navy, color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 18, fontWeight: 600 }}>发布</span>
      </div>
    </>
  );
};

const MapPanel: React.FC<{ children: React.ReactNode; f: number; zoom?: number; avatars?: number }> = ({ children, zoom = 1, avatars = 1 }) => (
  <div style={{ position: "absolute", inset: 22, borderRadius: 30, overflow: "hidden", border: "1.5px solid rgba(255,255,255,0.85)", boxShadow: "0 14px 40px rgba(40,55,90,0.1)",
    backgroundColor: "#eef1f6", backgroundImage: "radial-gradient(rgba(22,28,43,0.09) 1.4px, transparent 1.6px)", backgroundSize: "24px 24px" }}>
    <div style={{ position: "absolute", left: 26, top: 22, zIndex: 5, display: "flex", alignItems: "center", gap: 6, padding: "6px 16px 6px 6px", borderRadius: 999, background: "rgba(255,255,255,0.85)", border: "1.5px solid #fff", opacity: avatars }}>
      {CAST.map((c) => <Photo key={c.name} src={gen(c.img)} style={{ width: 38, height: 38, borderRadius: "50%" }} pos="50% 22%" />)}
      <span style={{ fontSize: 15, color: C.ink2, marginLeft: 6 }}>角色已锁定</span>
    </div>
    <div style={{ position: "absolute", left: 20, top: 40, width: 1440, height: 980, transform: `scale(${zoom})`, transformOrigin: "50% 45%" }}>{children}</div>
  </div>
);

// ---------- 镜头 6：故事地图按幕展开，场景图一张张揭开 ----------
export const S6Map: React.FC = () => {
  const f = useCurrentFrame();
  const n = shotT(6).frames;
  const a0 = wordAt(6, "act", 40, 0), a1 = wordAt(6, "act", 56, 1), tPaint = wordAt(6, "paints", 90);
  const actAt = [8, a0, a1, a1 + 14];
  const imgAt = (i: number) => tPaint + i * 3;
  const zoom = lerp(1.05, 0.98, inOut(p(f, 0, n)));
  return (
    <FrameBg>
      <AppWindow sideW={340} side={<StudioSide f={f} step={1} />}>
        <MapPanel f={f} zoom={zoom}><StoryMap f={f} actAt={actAt} imgAt={imgAt} /></MapPanel>
        <div style={{ position: "absolute", left: 50, right: 50, bottom: 40, display: "flex", gap: 22, alignItems: "center", fontSize: 17, color: C.ink2, padding: "14px 22px", borderRadius: 18,
          background: "rgba(255,255,255,0.9)", border: "1.5px solid #fff", ...rise(f, n - 40, 12) }}>
          <span style={{ width: 10, height: 10, borderRadius: "50%", background: C.good }} />结构没有问题<span>最长路线 4 步</span><span style={{ marginLeft: "auto", color: C.ink3 }}>9 SCENES · 3 ENDINGS · AUTOSAVED</span>
        </div>
        <ModuleTag f={f} en="STORY DESIGN" zh="故事线与画面" at={0} out={50} />
        <SampleNote />
      </AppWindow>
    </FrameBg>
  );
};

// ---------- 镜头 7：随时修改，五分钟后试玩 ----------
export const S7Edit: React.FC = () => {
  const f = useCurrentFrame();
  const tFive = wordAt(7, "five", 50), tPlay = wordAt(7, "playtesting", 95);
  const drawer = ease(p(f, 6, 18));
  const edit = p(f, 26, 46);
  const oldT = "先核验转账信息", newT = "先核验收款人和用途";
  const shown = f < 26 ? oldT : f < 34 ? oldT.slice(0, Math.max(0, oldT.length - Math.floor((f - 26) * 0.8))) : newT.slice(0, Math.floor((f - 34) * 1.2));
  return (
    <FrameBg>
      <AppWindow sideW={340} side={<StudioSide f={f} step={1} doneAt={[-1, tFive - 8, tFive - 2]} clickPlay={tPlay} />}>
        <MapPanel f={f} zoom={0.98}><StoryMap f={f + 500} actAt={[0, 0, 0, 0]} imgAt={() => 0} sel="a1" /></MapPanel>
        {/* 右侧抽屉：这一幕的场景图、对白、选项 */}
        <div style={{ position: "absolute", top: 22, bottom: 22, right: 22, width: 560, borderRadius: 30, background: "rgba(255,255,255,0.97)", boxShadow: "0 30px 70px rgba(40,55,90,0.22)",
          transform: `translateX(${(1 - drawer) * 620}px)`, padding: "28px 30px", display: "flex", flexDirection: "column", gap: 18, fontSize: 18 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}><b style={{ fontSize: 26, fontWeight: 600 }}>晨间三号窗</b><span style={{ fontSize: 15, color: C.ink3 }}>SC.01 · ACT I · 起点</span></div>
          <Photo src={gen("tl_scene01.webp")} style={{ height: 250, borderRadius: 20 }} />
          <div>
            <div style={{ fontSize: 15, fontWeight: 500, marginBottom: 8 }}>对白</div>
            <div style={{ padding: "12px 16px", borderRadius: 14, background: "rgba(22,28,43,0.035)", lineHeight: 1.6 }}><b style={{ fontWeight: 600 }}>陈桂芳</b>　小姑娘，快点帮我把钱转出去，时间很急，真的不能再等了！</div>
          </div>
          <div>
            <div style={{ fontSize: 15, fontWeight: 500, marginBottom: 8 }}>选项 · 2 个</div>
            {[
              { t: shown, to: "疑点浮现", tag: "合规", c: C.good, bg: "rgba(79,149,120,0.13)", editing: edit > 0 && edit < 1 },
              { t: "先快速开转账单", to: "匆忙开单", tag: "违规", c: C.bad, bg: "rgba(192,98,95,0.12)" },
            ].map((o, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", borderRadius: 16, marginTop: 8, border: o.editing ? `2px solid ${C.blue}` : "1.5px solid rgba(22,28,43,0.06)", background: "#fff" }}>
                <span style={{ flex: 1 }}>{o.t}{o.editing && <span style={{ display: "inline-block", width: 2, height: 20, background: C.blue, marginLeft: 2, verticalAlign: -3 }} />}</span>
                <span style={{ fontSize: 14, color: C.ink3 }}>通往 {o.to}</span>
                <span style={{ fontSize: 13, padding: "3px 10px", borderRadius: 99, background: o.bg, color: o.c, fontWeight: 600 }}>{o.tag}</span>
              </div>
            ))}
          </div>
        </div>
        {/* 计时 */}
        <div style={{ position: "absolute", left: 50, top: 40, padding: "10px 20px", borderRadius: 999, background: C.navy, color: "#fff", fontSize: 20, fontWeight: 600, zIndex: 8, ...rise(f, tFive - 4, 10) }}>
          可以试玩 · {String(4).padStart(2, "0")}:{String(Math.min(52, Math.round(52 * ease(p(f, tFive - 4, tFive + 14))))).padStart(2, "0")}
        </div>
        <SampleNote />
      </AppWindow>
      <Cursor f={f} appear={14} keys={[[14, 1400, 700], [26, 1470, 676], [tPlay - 12, 1470, 676], [tPlay, 150, 994]]} clicks={[26, tPlay]} />
    </FrameBg>
  );
};
