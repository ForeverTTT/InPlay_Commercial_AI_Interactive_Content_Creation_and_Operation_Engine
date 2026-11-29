import React from "react";
import { AbsoluteFill, Img, useCurrentFrame } from "remotion";
import {
  BrandBackdrop,
  C,
  Cursor,
  DemoNote,
  Divider,
  ease,
  img,
  Kicker,
  lerp,
  LogoMark,
  p,
  RealShot,
  rise,
  Title,
  Typewriter,
} from "./ui";

/* ---------------- 01  Brand open 0–119 ---------------- */
export const S01Brand: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill>
      <BrandBackdrop />
      <div
        style={{
          position: "absolute",
          left: 200,
          top: 470,
          height: 3,
          width: lerp(0, 1520, ease(p(f, 12, 50))),
          background: `linear-gradient(90deg,${C.blue},${C.purple} 55%,${C.sky})`,
          borderRadius: 2,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: "calc(50% - 60px)",
          top: 392,
          opacity: p(f, 32, 60),
          transform: `scale(${lerp(0.94, 1, ease(p(f, 32, 60)))})`,
          filter: `blur(${lerp(14, 0, p(f, 32, 60))}px)`,
        }}
      >
        <LogoMark />
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 530,
          textAlign: "center",
          fontSize: 96,
          fontWeight: 600,
          letterSpacing: "-0.03em",
          color: C.navy,
          ...rise(f, 58, 76, 16),
        }}
      >
        InPlay
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 660,
          textAlign: "center",
          fontSize: 30,
          color: "#5c6785",
          ...rise(f, 74, 88, 18),
        }}
      >
        Every scene, every choice, measured.
      </div>
    </AbsoluteFill>
  );
};

/* ---------------- 02  Two views 120–209 ---------------- */
export const S02TwoViews: React.FC = () => {
  const f = useCurrentFrame();
  const q = ease(p(f, 18, 48));
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <BrandBackdrop />
      {/* left employee thumbnail */}
      <div
        style={{
          position: "absolute",
          left: 220,
          top: 250,
          width: 480,
          height: 300,
          borderRadius: 18,
          overflow: "hidden",
          boxShadow: "0 22px 60px rgba(22,27,45,.18)",
          opacity: p(f, 2, 16),
          transform: `translateX(${lerp(-30, 0, q)}px)`,
        }}
      >
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(135deg,#141B2D 0%,#243356 100%)" }} />
        {/* code-drawn scene silhouette */}
        <div style={{ position: "absolute", left: 40, top: 40, width: 400, height: 170, borderRadius: 12, background: "rgba(156,207,251,.08)", border: "1px solid rgba(156,207,251,.2)" }} />
        <div style={{ position: "absolute", left: 60, top: 70, width: 150, height: 110, borderRadius: 8, background: "rgba(156,207,251,.14)" }} />
        <div style={{ position: "absolute", left: 230, top: 60, width: 180, height: 14, borderRadius: 4, background: "rgba(156,207,251,.2)" }} />
        <div style={{ position: "absolute", left: 230, top: 88, width: 140, height: 14, borderRadius: 4, background: "rgba(156,207,251,.16)" }} />
        <div style={{ position: "absolute", left: 230, top: 116, width: 160, height: 14, borderRadius: 4, background: "rgba(156,207,251,.12)" }} />
        <div style={{ position: "absolute", left: 40, top: 228, width: 300, height: 12, borderRadius: 4, background: "rgba(255,255,255,.4)" }} />
        <div style={{ position: "absolute", left: 40, top: 250, width: 240, height: 12, borderRadius: 4, background: "rgba(255,255,255,.22)" }} />
        <div style={{ position: "absolute", left: 16, bottom: 14, color: "#fff", fontSize: 19, letterSpacing: "0.1em" }}>
          EMPLOYEES PLAY
        </div>
      </div>
      {/* right manager thumbnail */}
      <div
        style={{
          position: "absolute",
          right: 220,
          top: 250,
          width: 480,
          height: 300,
          borderRadius: 18,
          overflow: "hidden",
          boxShadow: "0 22px 60px rgba(22,27,45,.18)",
          opacity: p(f, 2, 16),
          transform: `translateX(${lerp(30, 0, q)}px)`,
        }}
      >
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(135deg,#FBFCFE 0%,#E7ECF4 100%)" }} />
        {/* code-drawn analytics chart */}
        <div style={{ position: "absolute", left: 30, top: 30, width: 90, height: 44, borderRadius: 8, background: "rgba(91,132,245,.16)" }} />
        <div style={{ position: "absolute", left: 132, top: 30, width: 90, height: 44, borderRadius: 8, background: "rgba(91,132,245,.16)" }} />
        <div style={{ position: "absolute", left: 234, top: 30, width: 90, height: 44, borderRadius: 8, background: "rgba(91,132,245,.16)" }} />
        <div style={{ position: "absolute", left: 336, top: 30, width: 90, height: 44, borderRadius: 8, background: "rgba(91,132,245,.16)" }} />
        <svg style={{ position: "absolute", left: 30, top: 100 }} width="420" height="140" viewBox="0 0 420 140">
          <path d="M 10 120 L 90 70 L 170 90 L 250 35 L 330 55 L 410 15" fill="none" stroke={C.blue} strokeWidth="4" strokeLinecap="round" />
          {[[10,120],[90,70],[170,90],[250,35],[330,55],[410,15]].map((n,i)=><circle key={i} cx={n[0]} cy={n[1]} r={6} fill={C.blue} />)}
        </svg>
        <div style={{ position: "absolute", left: 16, bottom: 14, color: C.navy, fontSize: 19, letterSpacing: "0.1em" }}>
          MANAGERS MEASURE
        </div>
      </div>
      {/* converging lines */}
      <svg style={{ position: "absolute", inset: 0 }} width="1920" height="1080">
        <path d="M 700 400 C 850 400 850 470 960 470" fill="none" stroke={C.blue} strokeWidth="3"
          strokeDasharray="600" strokeDashoffset={lerp(600, 0, q)} opacity="0.85" />
        <path d="M 1220 400 C 1070 400 1070 470 960 470" fill="none" stroke={C.purple} strokeWidth="3"
          strokeDasharray="600" strokeDashoffset={lerp(600, 0, q)} opacity="0.85" />
      </svg>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 590,
          textAlign: "center",
          fontSize: 62,
          fontWeight: 600,
          color: C.navy,
          letterSpacing: "-0.02em",
          ...rise(f, 24, 42, 18),
        }}
      >
        One story. <span style={{ color: C.blue }}>Two views.</span>
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 686,
          textAlign: "center",
          fontSize: 28,
          color: "#6b7692",
          ...rise(f, 38, 56, 16),
        }}
      >
        Employees play. <span style={{ color: C.blue, fontWeight: 600 }}>Managers measure.</span>
      </div>
      <Divider width={0 + 560 * p(f, 52, 76)} style={{ position: "absolute", left: 680, top: 772 }} />
    </AbsoluteFill>
  );
};

/* ---------------- 03  Writer's room 210–389 ---------------- */
const BRIEF =
  "A new banker faces a supplier's gift and an unusual invoice, days before month-end close.";
export const S03Writer: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill>
      <RealShot name="g01.jpg" frame={f} from={0} to={150} zoomFrom={1} zoomTo={1.06} frost={0.9} />
      <div style={{ position: "absolute", left: 90, top: 96, ...rise(f, 4, 18) }}>
        <Kicker>THE WRITER'S ROOM</Kicker>
        <Title style={{ fontSize: 58, marginTop: 14 }}>From one line to a playable story</Title>
      </div>
      <div
        style={{
          position: "absolute",
          left: 90,
          top: 258,
          width: 1180,
          padding: "34px 40px",
          borderRadius: 18,
          background: "rgba(255,255,255,.96)",
          border: `1px solid ${C.line}`,
          boxShadow: "0 18px 50px rgba(22,27,45,.1)",
          ...rise(f, 16, 30),
        }}
      >
        <div style={{ fontSize: 19, color: C.muted, letterSpacing: "0.06em", marginBottom: 16 }}>
          OPENING LINE
        </div>
        <Typewriter
          text={BRIEF}
          frame={f}
          start={30}
          end={96}
          style={{ fontSize: 36, lineHeight: 1.5, color: C.navy, minHeight: 112 }}
        />
        <div
          style={{
            marginTop: 22,
            display: "inline-flex",
            alignItems: "center",
            gap: 12,
            padding: "12px 20px",
            borderRadius: 999,
            background: "rgba(196,182,255,.22)",
            border: `1px solid ${C.purple}`,
            color: "#5b4fa8",
            fontSize: 20,
            opacity: p(f, 100, 118),
          }}
        >
          Knowledge base attached · Bank Code of Conduct · 18 points
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          left: 90,
          top: 620,
          padding: "18px 34px",
          borderRadius: 12,
          fontSize: 23,
          fontWeight: 600,
          color: C.navy,
          background: `linear-gradient(100deg,${C.purple},${C.sky})`,
          opacity: p(f, 126, 142),
          transform: `scale(${lerp(0.96, 1, ease(p(f, 126, 142)))})`,
        }}
      >
        START CREATING
      </div>
      <Cursor frame={f} appear={20} path={[20, 34, 300, 820, 690, 690]} />
      <DemoNote />
    </AbsoluteFill>
  );
};

/* ---------------- 04  Casting 390–569 ---------------- */
const CAST = [
  "Lin Xiaotong",
  "Li Taiming",
  "Zhou Min",
  "Chen Yufan",
  "Wang Li",
];
export const S04Casting: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill>
      <RealShot name="g09.jpg" frame={f} from={0} to={160} zoomFrom={1.02} zoomTo={1} frost={0.9} />
      <div style={{ position: "absolute", left: 90, top: 92, ...rise(f, 2, 16) }}>
        <Kicker>CHARACTER DESIGN</Kicker>
        <Title style={{ fontSize: 58, marginTop: 12 }}>Casting your story</Title>
      </div>
      <div style={{ position: "absolute", left: 90, top: 226, display: "flex", gap: 18 }}>
        {CAST.map((name, i) => {
          const st = 14 + i * 10;
          return (
            <div
              key={name}
              style={{
                width: 300,
                padding: "18px 18px 22px",
                borderRadius: 16,
                background: "rgba(255,255,255,.96)",
                border: `1px solid ${C.line}`,
                boxShadow: "0 14px 36px rgba(22,27,45,.1)",
                opacity: p(f, st, st + 12),
                transform: `translateY(${lerp(28, 0, ease(p(f, st, st + 12)))}px)`,
              }}
            >
              <div style={{ height: 168, borderRadius: 10, overflow: "hidden", background: C.ice }}>
                <Img
                  src={img(i === 0 ? "avatar-0.webp" : i === 1 ? "avatar-1.webp" : "avatar-2.webp")}
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              </div>
              <div style={{ marginTop: 14, fontSize: 23, color: C.navy, fontWeight: 600 }}>{name}</div>
              <div style={{ marginTop: 6, fontSize: 17, color: C.muted }}>
                {i === 0 ? "New banker · You" : i === 1 ? "Senior colleague" : "Compliance team"}
              </div>
              <div style={{ marginTop: 10, fontSize: 18, color: C.green, opacity: p(f, 92 + i * 6, 104 + i * 6) }}>
                ✓ approved
              </div>
            </div>
          );
        })}
      </div>
      <div
        style={{
          position: "absolute",
          left: 90,
          top: 700,
          padding: "16px 26px",
          borderRadius: 12,
          background: "rgba(255,255,255,.94)",
          border: `1px solid ${C.line}`,
          fontSize: 22,
          color: C.navy,
          ...rise(f, 108, 124),
        }}
      >
        THE SCALE · <span style={{ color: C.blue, fontWeight: 600 }}>15 scenes · 5 endings · 4 acts</span>
      </div>
      <div
        style={{
          position: "absolute",
          right: 90,
          top: 700,
          fontSize: 22,
          color: C.green,
          fontWeight: 600,
          ...rise(f, 124, 140),
        }}
      >
        ✓ Cast locked by author
      </div>
      <Cursor frame={f} appear={70} path={[70, 88, 400, 1180, 620, 560]} />
      <DemoNote />
    </AbsoluteFill>
  );
};

/* ---------------- 05  Story map 570–779 ---------------- */
export const S05StoryMap: React.FC = () => {
  const f = useCurrentFrame();
  const draw = ease(p(f, 44, 104));
  const nodes = [
    { x: 200, y: 470, label: "OPENING" },
    { x: 520, y: 350, label: "ACT I" },
    { x: 520, y: 600, label: "ACT I" },
    { x: 900, y: 350, label: "ACT II" },
    { x: 900, y: 600, label: "ACT II" },
    { x: 1300, y: 350, label: "ACT III" },
    { x: 1300, y: 600, label: "ACT III" },
    { x: 1660, y: 470, label: "ENDING" },
  ];
  const edges: [number, number][] = [
    [0, 1], [0, 2], [1, 3], [2, 4], [3, 5], [4, 6], [5, 7], [6, 7],
  ];
  return (
    <AbsoluteFill>
      <RealShot name="g04.jpg" frame={f} from={0} to={170} zoomFrom={1.05} zoomTo={1} frost={0.92} />
      <div style={{ position: "absolute", left: 90, top: 84, ...rise(f, 2, 16) }}>
        <Kicker>BRANCHING STORYLINE</Kicker>
        <Title style={{ fontSize: 56, marginTop: 10 }}>Building the storyline</Title>
      </div>
      <div
        style={{
          position: "absolute",
          left: 90,
          top: 190,
          fontSize: 21,
          color: C.muted,
          letterSpacing: "0.04em",
          ...rise(f, 10, 24),
        }}
      >
        15 SCENES · 5 ENDINGS · AUTOSAVED
      </div>
      <svg style={{ position: "absolute", inset: 0 }} width="1920" height="1080">
        {edges.map(([a, b], i) => (
          <path
            key={i}
            d={`M ${nodes[a].x + 92} ${nodes[a].y + 27} C ${nodes[a].x + 160} ${nodes[a].y + 27} ${nodes[b].x - 60} ${nodes[b].y + 27} ${nodes[b].x} ${nodes[b].y + 27}`}
            fill="none"
            stroke={C.blue}
            strokeWidth="2.6"
            strokeDasharray="300"
            strokeDashoffset={lerp(300, 0, p(f, 26 + i * 5, 60 + i * 5))}
            opacity="0.75"
          />
        ))}
      </svg>
      {nodes.map((n, i) => {
        const st = 20 + i * 8;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: n.x,
              top: n.y,
              width: 184,
              padding: "14px 16px",
              borderRadius: 12,
              background: "rgba(255,255,255,.97)",
              border: `1.5px solid ${i === 7 ? C.green : C.blue}`,
              boxShadow: "0 10px 30px rgba(22,27,45,.12)",
              opacity: p(f, st, st + 10),
              transform: `scale(${lerp(0.92, 1, ease(p(f, st, st + 10)))})`,
            }}
          >
            <div style={{ fontSize: 15, color: C.muted, letterSpacing: "0.08em" }}>{n.label}</div>
            <div style={{ fontSize: 19, color: C.navy, marginTop: 5, fontWeight: 500 }}>
              {i === 0 ? "Month-end pressure" : i === 7 ? "Integrity holds" : i % 2 ? "Verify invoice" : "Choose a path"}
            </div>
          </div>
        );
      })}
      <div
        style={{
          position: "absolute",
          right: 90,
          top: 700,
          padding: "16px 24px",
          borderRadius: 12,
          background: "rgba(79,149,120,.14)",
          border: `1px solid ${C.green}`,
          color: C.green,
          fontSize: 22,
          fontWeight: 600,
          ...rise(f, 118, 136),
        }}
      >
        ✓ Structure valid · Longest path: 6 steps
      </div>
      <div style={{ opacity: draw * 0 }} />
      <Cursor frame={f} appear={100} path={[100, 120, 1000, 520, 400, 390]} />
      <DemoNote />
    </AbsoluteFill>
  );
};

/* ---------------- 06  Publish 780–929 ---------------- */
export const S06Publish: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill>
      <RealShot name="03_works.png" frame={f} from={0} to={140} zoomFrom={1.04} zoomTo={1} frost={0.9} />
      <div style={{ position: "absolute", left: 90, top: 92, ...rise(f, 2, 16) }}>
        <Kicker>PUBLISH</Kicker>
        <Title style={{ fontSize: 58, marginTop: 12 }}>One click. One private link.</Title>
      </div>
      <div
        style={{
          position: "absolute",
          left: 90,
          top: 240,
          width: 940,
          padding: "34px 38px",
          borderRadius: 18,
          background: "rgba(255,255,255,.97)",
          border: `1px solid ${C.line}`,
          boxShadow: "0 20px 54px rgba(22,27,45,.12)",
          ...rise(f, 12, 28),
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div style={{ fontSize: 19, color: C.muted, letterSpacing: "0.05em" }}>SC.11 · FINALE</div>
            <div style={{ fontSize: 34, color: C.navy, fontWeight: 600, marginTop: 8 }}>
              Integrity Holds
            </div>
          </div>
          <div style={{ fontSize: 19, color: C.blue }}>Play from here →</div>
        </div>
        <div style={{ marginTop: 30, fontSize: 20, color: C.muted }}>Access</div>
        <div style={{ marginTop: 8, fontSize: 26, color: C.navy }}>Private link · V1</div>
        <div
          style={{
            marginTop: 28,
            display: "inline-block",
            padding: "16px 28px",
            borderRadius: 12,
            fontSize: 22,
            fontWeight: 600,
            color: C.navy,
            background: `linear-gradient(100deg,${C.purple},${C.sky})`,
            opacity: p(f, 44, 58),
          }}
        >
          Publish story
        </div>
        <div
          style={{
            marginTop: 20,
            fontSize: 26,
            color: C.green,
            fontWeight: 600,
            ...rise(f, 74, 90),
          }}
        >
          ✓ Your story is live. · Link copied
        </div>
      </div>
      <Cursor frame={f} appear={30} path={[30, 46, 520, 560, 260, 560]} />
      <DemoNote />
    </AbsoluteFill>
  );
};

/* ---------------- 07  Now playing 930–1049 ---------------- */
export const S07NowPlaying: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: C.darkInk, overflow: "hidden" }}>
      <Img
        src={img("g11.jpg")}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: `scale(${lerp(1, 1.06, p(f, 0, 118))})`,
        }}
      />
      <AbsoluteFill style={{ background: "linear-gradient(90deg,#060A16 0%,#060A16 38%,rgba(6,10,22,.94) 54%,rgba(6,10,22,.15) 100%),linear-gradient(180deg,rgba(6,10,22,.55) 0%,transparent 40%,rgba(6,10,22,.92) 100%)" }} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 64, background: "rgba(6,10,22,.92)" }} />
      <div style={{ position: "absolute", left: 90, top: 92, opacity: p(f, 4, 16) }}>
        <div style={{ fontSize: 19, color: C.sky, letterSpacing: "0.16em" }}>NOW PLAYING</div>
        <div style={{ fontSize: 66, color: "#fff", fontWeight: 600, marginTop: 14, letterSpacing: "-0.02em" }}>
          Night of the Hidden Ledger
        </div>
        <div style={{ fontSize: 24, color: "#c3cee8", marginTop: 12 }}>
          A financial-compliance story · ≈5 min · 5 endings
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          left: 90,
          bottom: 110,
          padding: "18px 46px",
          borderRadius: 999,
          background: "rgba(255,255,255,.95)",
          color: C.navy,
          fontSize: 26,
          fontWeight: 600,
          ...rise(f, 36, 54),
        }}
      >
        START STORY
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 46,
          textAlign: "center",
          fontSize: 21,
          color: "#aeb9d4",
          ...rise(f, 52, 70),
        }}
      >
        Your decisions shape what happens next.
      </div>
      <Cursor frame={f} appear={60} path={[60, 74, 700, 900, 250, 1000]} />
    </AbsoluteFill>
  );
};

/* ---------------- 08  Play & decision 1050–1259 ---------------- */
export const S08Decision: React.FC = () => {
  const f = useCurrentFrame();
  const NARR =
    "Night falls over the Lujiazui skyline. You are alone at the procurement desk, the bid files stacked beside your keyboard.";
  return (
    <AbsoluteFill style={{ background: C.darkInk, overflow: "hidden" }}>
      <Img
        src={img("g15.jpg")}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          objectPosition: "center 30%",
          transform: `scale(${lerp(1, 1.06, p(f, 0, 200))})`,
        }}
      />
      <AbsoluteFill style={{ background: "linear-gradient(180deg,rgba(6,10,22,.88) 0%,rgba(6,10,22,.2) 30%,rgba(6,10,22,.4) 52%,#060A16 80%)" }} />
      <div style={{ position: "absolute", left: 64, top: 48, display: "flex", gap: 14 }}>
        <span style={{ padding: "10px 20px", border: "1px solid rgba(255,255,255,.3)", borderRadius: 999, color: "#eaf0ff", fontSize: 18, background: "rgba(10,16,32,.4)" }}>
          INPLAY INTERACTIVE STORY
        </span>
        <span style={{ padding: "10px 20px", borderRadius: 999, color: "#eaf0ff", fontSize: 18, background: "rgba(104,132,247,.35)" }}>
          SC.01 · MONTH-END · 48 HOURS LEFT
        </span>
      </div>
      {/* narration typewriter */}
      <div
        style={{
          position: "absolute",
          left: 64,
          right: 64,
          bottom: 250,
          opacity: p(f, 4, 14) * (1 - p(f, 76, 88)),
        }}
      >
        <Typewriter
          text={NARR}
          frame={f}
          start={12}
          end={68}
          style={{ fontSize: 34, lineHeight: 1.6, color: "#f4f7ff", textShadow: "0 1px 8px rgba(0,0,0,.5)" }}
        />
      </div>
      {/* dialogue */}
      <div
        style={{
          position: "absolute",
          left: 64,
          right: 64,
          bottom: 276,
          opacity: p(f, 74, 86) * (1 - p(f, 120, 128)),
          transform: `translateY(${lerp(24, 0, ease(p(f, 74, 86)))}px)`,
        }}
      >
        <div style={{ fontSize: 19, color: C.sky, letterSpacing: "0.08em", marginBottom: 12 }}>
          LI TAIMING
        </div>
        <div style={{ fontSize: 42, color: "#fff", lineHeight: 1.45, textShadow: "0 2px 12px rgba(0,0,0,.6)" }}>
          "Take your time. You'll get used to it."
        </div>
      </div>
      {/* choices */}
      <div
        style={{
          position: "absolute",
          left: 64,
          right: 64,
          bottom: 56,
          opacity: p(f, 122, 134),
          transform: `translateY(${lerp(40, 0, ease(p(f, 122, 134)))}px)`,
        }}
      >
        <div style={{ fontSize: 28, color: "#fff", marginBottom: 18 }}>What do you do?</div>
        {[
          "01  Ask about the gift-registration process",
          "02  Check the bid list first",
        ].map((t, i) => (
          <div
            key={i}
            style={{
              display: "flex",
              alignItems: "center",
              width: 1120,
              padding: "20px 30px",
              marginBottom: 14,
              borderRadius: 14,
              background: i === 0 && f > 160 ? "rgba(104,132,247,.4)" : "rgba(20,27,45,.8)",
              border: `1px solid ${i === 0 && f > 160 ? C.sky : "rgba(180,200,255,.35)"}`,
              color: "#eef3ff",
              fontSize: 26,
            }}
          >
            {t}
          </div>
        ))}
      </div>
      <Cursor frame={f} appear={132} path={[132, 152, 900, 520, 300, 800]} />
    </AbsoluteFill>
  );
};
