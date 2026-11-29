import React from "react";
import { AbsoluteFill, Img, useCurrentFrame } from "remotion";
import {
  BrandBackdrop,
  C,
  count,
  Cursor,
  DemoNote,
  ease,
  img,
  Kicker,
  lerp,
  LogoMark,
  p,
  RealShot,
  rise,
  StatCard,
  Title,
} from "./ui";

/* ---------------- 09  Ending & route 1260–1439 ---------------- */
export const S09Ending: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: C.darkInk, overflow: "hidden" }}>
      <Img
        src={img("g14.jpg")}
        style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${lerp(1, 1.05, p(f, 0, 170))})` }}
      />
      <AbsoluteFill style={{ background: "linear-gradient(90deg,#060A16 0%,#060A16 42%,rgba(6,10,22,.9) 56%,rgba(6,10,22,.9) 100%)" }} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 64, background: "rgba(6,10,22,.93)" }} />
      <div style={{ position: "absolute", left: 90, top: 130, ...rise(f, 4, 20, 24) }}>
        <div style={{ fontSize: 20, color: C.sky, letterSpacing: "0.16em" }}>THE END · 1 / 5</div>
        <div style={{ fontSize: 78, color: "#fff", fontWeight: 600, marginTop: 16, letterSpacing: "-0.02em" }}>
          Integrity Holds
        </div>
        <div
          style={{
            display: "inline-block",
            marginTop: 20,
            padding: "10px 22px",
            borderRadius: 999,
            background: "rgba(79,149,120,.26)",
            border: `1px solid ${C.green}`,
            color: "#bfe6d5",
            fontSize: 21,
          }}
        >
          GOOD ENDING
        </div>
      </div>
      <div style={{ position: "absolute", left: 90, top: 500, ...rise(f, 34, 50) }}>
        <div style={{ fontSize: 20, color: "#9fb0d0", letterSpacing: "0.1em" }}>YOUR CUT · 6 SCENES</div>
        <div style={{ marginTop: 16, display: "flex", gap: 12, alignItems: "center" }}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <React.Fragment key={i}>
              <div
                style={{
                  width: 62,
                  height: 62,
                  borderRadius: 12,
                  background: i <= Math.floor(p(f, 46, 100) * 6) ? C.blue : "rgba(255,255,255,.12)",
                  border: "1px solid rgba(160,185,255,.5)",
                  opacity: p(f, 40 + i * 6, 52 + i * 6),
                }}
              />
              {i < 5 && <div style={{ width: 18, height: 2, background: "rgba(160,185,255,.5)" }} />}
            </React.Fragment>
          ))}
        </div>
        <div style={{ marginTop: 28, fontSize: 24, color: "#dbe4f7" }}>
          Ending gallery · <span style={{ color: C.sky, fontWeight: 600 }}>1 / 5 unlocked</span>
        </div>
      </div>
      {/* opaque panel to mask the Chinese ending gallery underneath */}
      <div
        style={{
          position: "absolute",
          right: 40,
          top: 150,
          width: 760,
          height: 700,
          borderRadius: 18,
          background: "#0d1526",
          opacity: p(f, 60, 74),
        }}
      />
      {/* story path — drawn in code, English only */}
      <div
        style={{
          position: "absolute",
          right: 90,
          top: 250,
          width: 620,
          padding: "22px 24px 26px",
          borderRadius: 16,
          background: "rgba(255,255,255,.96)",
          border: `1px solid ${C.line}`,
          boxShadow: "0 24px 60px rgba(0,0,0,.45)",
          opacity: p(f, 70, 92),
        }}
      >
        <div style={{ fontSize: 17, color: C.muted, letterSpacing: "0.1em", marginBottom: 16 }}>
          STORY MAP · YOUR PATH
        </div>
        <svg width="570" height="150" viewBox="0 0 570 150">
          <path d="M 40 75 C 130 75 130 35 220 35" fill="none" stroke={C.blue} strokeWidth="3" />
          <path d="M 220 35 C 310 35 310 95 400 95" fill="none" stroke={C.blue} strokeWidth="3" />
          <path d="M 400 95 C 480 95 480 75 540 75" fill="none" stroke={C.green} strokeWidth="3" />
          {[[40, 75], [220, 35], [400, 95], [540, 75]].map((n, i) => (
            <circle key={i} cx={n[0]} cy={n[1]} r={10} fill={i === 3 ? C.green : C.blue} />
          ))}
        </svg>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8, fontSize: 16, color: C.navy }}>
          <span>Opening</span><span>Decision</span><span>Verify</span><span style={{ color: C.green, fontWeight: 600 }}>Ending</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};

/* ---------------- 10  Bridge 1440–1559 ---------------- */
export const S10Bridge: React.FC = () => {
  const f = useCurrentFrame();
  const q = ease(p(f, 10, 78));
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <BrandBackdrop />
      <svg style={{ position: "absolute", inset: 0 }} width="1920" height="1080">
        <path
          d="M 180 540 C 700 540 900 460 1740 460"
          fill="none"
          stroke={C.blue}
          strokeWidth="3"
          strokeDasharray="1800"
          strokeDashoffset={lerp(1800, 0, q)}
          opacity="0.8"
        />
      </svg>
      <div
        style={{
          position: "absolute",
          left: lerp(200, 1660, q) - 18,
          top: lerp(524, 442, q),
          width: 36,
          height: 36,
          borderRadius: "50%",
          background: C.blue,
          boxShadow: `0 0 0 12px rgba(104,132,247,.18), 0 0 30px ${C.blue}`,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 360,
          textAlign: "center",
          ...rise(f, 14, 30, 20),
        }}
      >
        <div style={{ fontSize: 64, fontWeight: 600, color: C.navy }}>Every choice becomes data.</div>
        <div style={{ fontSize: 28, color: C.muted, marginTop: 18 }}>
          Decision recorded · Syncing to analytics
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          left: 160,
          bottom: 200,
          fontSize: 19,
          color: C.muted,
          letterSpacing: "0.1em",
          ...rise(f, 8, 20),
        }}
      >
        PLAYER
      </div>
      <div
        style={{
          position: "absolute",
          right: 160,
          bottom: 200,
          fontSize: 19,
          color: C.blue,
          letterSpacing: "0.1em",
          ...rise(f, 60, 76),
        }}
      >
        DASHBOARD
      </div>
    </AbsoluteFill>
  );
};

/* ---------------- 11  Dashboard 1560–1739 ---------------- */
export const S11Dashboard: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill>
      <RealShot name="04_dashboard.png" frame={f} from={0} to={170} zoomFrom={1.05} zoomTo={1} frost={0.9} />
      <div style={{ position: "absolute", left: 70, top: 60, ...rise(f, 2, 16) }}>
        <Kicker>DASHBOARD</Kicker>
        <Title style={{ fontSize: 50, marginTop: 8 }}>Night of the Hidden Ledger</Title>
      </div>
      <div style={{ position: "absolute", left: 70, top: 178, display: "flex", gap: 16 }}>
        {[
          { label: "Plays", value: `${count(f, 24, 60, 14)}`, tone: "normal" as const },
          { label: "Audience", value: `${count(f, 30, 66, 14)}`, tone: "normal" as const },
          { label: "Completion", value: `${count(f, 36, 74, 100)}%`, tone: "ok" as const },
          { label: "Walkout", value: `${count(f, 44, 82, 14)}%`, tone: "warn" as const },
        ].map((s, i) => (
          <div key={s.label} style={{ opacity: p(f, 18 + i * 6, 30 + i * 6), transform: `translateY(${lerp(16, 0, ease(p(f, 18 + i * 6, 30 + i * 6)))}px)` }}>
            <StatCard label={s.label} value={s.value} tone={s.tone} style={{ width: 240, minHeight: 120, padding: "18px 22px" }} />
          </div>
        ))}
      </div>
      <div
        style={{
          position: "absolute",
          left: 70,
          top: 350,
          width: 1180,
          padding: "24px 26px",
          borderRadius: 16,
          background: "rgba(255,255,255,.95)",
          border: `1px solid ${C.line}`,
          boxShadow: "0 16px 44px rgba(22,27,45,.1)",
          ...rise(f, 60, 78),
        }}
      >
        <div style={{ fontSize: 20, color: C.muted, marginBottom: 14 }}>THE STORY FLOW · branch weight = player count</div>
        <svg width="1120" height="240" viewBox="0 0 1120 240">
          {[
            [40, 120, 300, 60, 3],
            [40, 120, 300, 180, 2],
            [300, 60, 620, 60, 5],
            [300, 180, 620, 180, 3],
            [620, 60, 1000, 120, 4],
            [620, 180, 1000, 120, 2],
          ].map((e, i) => (
            <path
              key={i}
              d={`M ${e[0]} ${e[1]} C ${(e[0] + e[2]) / 2} ${e[1]} ${(e[0] + e[2]) / 2} ${e[3]} ${e[2]} ${e[3]}`}
              fill="none"
              stroke={i === 5 ? C.red : C.blue}
              strokeWidth={e[4]}
              strokeDasharray="700"
              strokeDashoffset={lerp(700, 0, p(f, 78 + i * 5, 118 + i * 5))}
              opacity={0.35 + 0.12 * e[4]}
            />
          ))}
          {[[40, 120], [300, 60], [300, 180], [620, 60], [620, 180], [1000, 120]].map((n, i) => (
            <circle key={i} cx={n[0]} cy={n[1]} r={9} fill={i === 5 ? C.red : C.blue} opacity={p(f, 70 + i * 5, 84 + i * 5)} />
          ))}
        </svg>
      </div>
      <DemoNote />
    </AbsoluteFill>
  );
};

/* ---------------- 12  Training report 1740–1949 ---------------- */
export const S12Report: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill>
      <RealShot name="report.jpg" frame={f} from={0} to={190} zoomFrom={1.02} zoomTo={1} frost={0.98} />
      <div style={{ position: "absolute", left: 90, top: 70, ...rise(f, 4, 18) }}>
        <Kicker>TRAINING REPORT</Kicker>
        <Title style={{ fontSize: 54, marginTop: 10 }}>Play becomes evidence</Title>
        <div style={{ fontSize: 21, color: C.muted, marginTop: 10 }}>
          Night of the Hidden Ledger · Financial compliance · Last 7 days
        </div>
      </div>
      <div style={{ position: "absolute", left: 90, top: 250, width: 900, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18 }}>
        {[
          { label: "Plays", value: `${count(f, 22, 64, 14)}`, tone: "normal" as const },
          { label: "Completion", value: `${count(f, 28, 70, 100)}%`, tone: "ok" as const },
          { label: "Game over", value: `${count(f, 34, 76, 14)}%`, tone: "warn" as const },
          { label: "Knowledge · conflict of interest", value: `${count(f, 40, 84, 42)}%`, tone: "warn" as const },
        ].map((s, i) => (
          <div key={s.label} style={{ opacity: p(f, 16 + i * 7, 28 + i * 7), transform: `translateY(${lerp(16, 0, ease(p(f, 16 + i * 7, 28 + i * 7)))}px)` }}>
            <StatCard label={s.label} value={s.value} tone={s.tone} style={{ minHeight: 130, padding: "20px 24px" }} />
          </div>
        ))}
      </div>
      <div
        style={{
          position: "absolute",
          left: 90,
          top: 690,
          padding: "16px 30px",
          borderRadius: 12,
          fontSize: 22,
          fontWeight: 600,
          color: C.navy,
          background: `linear-gradient(100deg,${C.purple},${C.sky})`,
          opacity: p(f, 88, 102),
        }}
      >
        Generate analysis
      </div>
      <div
        style={{
          position: "absolute",
          left: 90,
          top: 772,
          width: 1000,
          fontSize: 22,
          lineHeight: 1.5,
          color: "#4a5570",
          opacity: p(f, 108, 122),
        }}
      >
        AI summary: <span style={{ color: C.blue, fontWeight: 600 }}>42%</span> missed the conflict-of-interest rule.
        The weakest choice was <span style={{ color: C.red, fontWeight: 600 }}>"risk it myself"</span> — 56% of players.
      </div>
      <Cursor frame={f} appear={76} path={[76, 92, 700, 420, 260, 720]} />
      <DemoNote />
    </AbsoluteFill>
  );
};

/* ---------------- 13  Weak points 1950–2129 ---------------- */
export const S13WeakPoints: React.FC = () => {
  const f = useCurrentFrame();
  const bars = [
    ["Gifts & hospitality", 56, C.blue],
    ["Conflict of interest", 42, C.red],
    ["Declaration & recusal", 40, C.red],
    ["Invoice verification", 78, C.green],
  ] as const;
  return (
    <AbsoluteFill>
      <RealShot name="06_report1.png" frame={f} from={0} to={170} zoomFrom={1.04} zoomTo={1} frost={0.96} />
      <div style={{ position: "absolute", left: 90, top: 80, ...rise(f, 2, 16) }}>
        <Kicker>KNOWLEDGE POINT MASTERY</Kicker>
        <Title style={{ fontSize: 56, marginTop: 10 }}>Where they got it wrong</Title>
      </div>
      <div style={{ position: "absolute", left: 90, top: 230, width: 1120 }}>
        {bars.map(([label, val, color], i) => {
          const st = 20 + i * 14;
          return (
            <div key={label} style={{ marginBottom: 34, opacity: p(f, st, st + 12) }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 25, color: C.navy, marginBottom: 12 }}>
                <span>{label}</span>
                <span style={{ color, fontWeight: 600 }}>{count(f, st + 6, st + 40, val)}%</span>
              </div>
              <div style={{ height: 18, borderRadius: 9, background: "#e5eaf4", overflow: "hidden" }}>
                <div
                  style={{
                    height: "100%",
                    width: `${lerp(0, val, ease(p(f, st + 6, st + 44)))}%`,
                    background: color,
                    borderRadius: 9,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
      <div
        style={{
          position: "absolute",
          left: 90,
          bottom: 92,
          padding: "20px 28px",
          borderRadius: 14,
          background: "rgba(192,98,95,.1)",
          border: `1px solid ${C.red}`,
          fontSize: 24,
          color: "#a8524f",
          ...rise(f, 108, 124),
        }}
      >
        Most common wrong choice: <b>"Risk it myself"</b> · 56% of players
      </div>
      <DemoNote />
    </AbsoluteFill>
  );
};

/* ---------------- 14  Risk paths 2130–2339 ---------------- */
export const S14RiskPaths: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill>
      <RealShot name="07_report2.png" frame={f} from={0} to={190} zoomFrom={1.05} zoomTo={1} frost={0.96} />
      <div style={{ position: "absolute", left: 90, top: 80, ...rise(f, 2, 16) }}>
        <Kicker>DECISION PATHS</Kicker>
        <Title style={{ fontSize: 56, marginTop: 10 }}>Risk is measured, not guessed</Title>
      </div>
      <div style={{ position: "absolute", left: 90, top: 240, width: 1100, ...rise(f, 18, 34) }}>
        <div style={{ fontSize: 24, color: C.navy, marginBottom: 16 }}>Compliant vs. violating paths</div>
        <div style={{ display: "flex", height: 46, borderRadius: 12, overflow: "hidden", background: "#e5eaf4" }}>
          <div style={{ width: `${lerp(0, 52, ease(p(f, 30, 78)))}%`, background: C.blue, display: "flex", alignItems: "center", paddingLeft: 20, color: "#fff", fontSize: 22, fontWeight: 600 }}>
            {count(f, 30, 78, 52)}%
          </div>
          <div style={{ flex: 1, background: C.red, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: 22, fontWeight: 600 }}>
            {count(f, 30, 78, 48)}%
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12, fontSize: 20, color: C.muted }}>
          <span>Compliant</span><span>Violation</span>
        </div>
      </div>
      <div style={{ position: "absolute", left: 90, top: 500, display: "flex", gap: 20, ...rise(f, 90, 108) }}>
        <StatCard label="Exit reason" value="100%" tone="warn" style={{ width: 320, minHeight: 132 }} />
        <div style={{ width: 360, padding: "20px 24px", borderRadius: 14, background: "rgba(255,255,255,.95)", border: `1px solid ${C.line}`, fontSize: 21, color: C.navy, lineHeight: 1.5 }}>
          <b>Knowingly violated policy</b>
          <div style={{ color: C.muted, fontSize: 18, marginTop: 8 }}>Every exit traces back to the exact rule it broke.</div>
        </div>
        <StatCard label="Fill-in pass rate" value="67%" tone="normal" style={{ width: 300, minHeight: 132 }} />
      </div>
      <DemoNote />
    </AbsoluteFill>
  );
};

/* ---------------- 15  Knowledge base 2340–2519 ---------------- */
export const S15Knowledge: React.FC = () => {
  const f = useCurrentFrame();
  const items = [
    "01·01  Basic principles",
    "01·02  Value limit & declaration",
    "02·01  Gifts & hospitality",
    "03·02  Conflict of interest",
  ];
  return (
    <AbsoluteFill>
      <RealShot name="08_knowledge.png" frame={f} from={0} to={170} zoomFrom={1.04} zoomTo={1} frost={0.94} />
      <div style={{ position: "absolute", left: 90, top: 78, ...rise(f, 2, 16) }}>
        <Kicker>KNOWLEDGE BASE</Kicker>
        <Title style={{ fontSize: 56, marginTop: 10 }}>The rulebook is the source</Title>
        <div style={{ fontSize: 21, color: C.muted, marginTop: 10 }}>
          Example Bank Code of Conduct · 18 points · 5 categories
        </div>
      </div>
      <div style={{ position: "absolute", left: 90, top: 260, width: 700 }}>
        {items.map((it, i) => {
          const st = 20 + i * 12;
          return (
            <div
              key={it}
              style={{
                padding: "18px 24px",
                marginBottom: 14,
                borderRadius: 12,
                background: "rgba(255,255,255,.95)",
                border: `1px solid ${C.line}`,
                fontSize: 24,
                color: i === 3 ? C.blue : C.navy,
                fontWeight: i === 3 ? 600 : 400,
                opacity: p(f, st, st + 12),
                transform: `translateX(${lerp(-20, 0, ease(p(f, st, st + 12)))}px)`,
              }}
            >
              {it}
            </div>
          );
        })}
      </div>
      <div
        style={{
          position: "absolute",
          right: 90,
          top: 300,
          width: 620,
          padding: "26px 30px",
          borderRadius: 16,
          background: "rgba(255,255,255,.97)",
          border: `1px solid ${C.line}`,
          boxShadow: "0 18px 46px rgba(22,27,45,.1)",
          ...rise(f, 72, 90),
        }}
      >
        <div style={{ fontSize: 19, color: C.muted, letterSpacing: "0.06em" }}>POINT · 03·02</div>
        <div style={{ fontSize: 30, color: C.navy, fontWeight: 600, marginTop: 10 }}>Conflict of interest</div>
        <div style={{ fontSize: 21, color: "#4a5570", lineHeight: 1.55, marginTop: 14 }}>
          "Employees must declare any personal interest in a supplier before any approval is given."
        </div>
        <div style={{ marginTop: 18, paddingTop: 16, borderTop: `1px solid ${C.line}`, fontSize: 20, color: C.blue }}>
          Linked story → Night of the Hidden Ledger
        </div>
      </div>
      <Cursor frame={f} appear={64} path={[64, 80, 500, 690, 760, 470]} />
      <DemoNote />
    </AbsoluteFill>
  );
};

/* ---------------- 16  Closing 2520–2699 ---------------- */
export const S16Closing: React.FC = () => {
  const f = useCurrentFrame();
  const q = ease(p(f, 0, 46));
  return (
    <AbsoluteFill>
      <BrandBackdrop />
      <svg style={{ position: "absolute", inset: 0 }} width="1920" height="1080">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <path
            key={i}
            d={`M ${lerp(200 + i * 300, 960, q)} ${lerp(200 + (i % 2) * 680, 540, q)} L ${lerp(200 + i * 300, 960, q)} ${lerp(880 - (i % 2) * 680, 540, q)}`}
            stroke={i % 2 ? C.purple : C.blue}
            strokeWidth="2"
            opacity={lerp(0.7, 0, q)}
          />
        ))}
      </svg>
      <div
        style={{
          position: "absolute",
          left: "calc(50% - 60px)",
          top: 340,
          opacity: p(f, 38, 58),
          transform: `scale(${lerp(0.92, 1, ease(p(f, 38, 58)))})`,
        }}
      >
        <LogoMark />
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 490,
          textAlign: "center",
          fontSize: 92,
          fontWeight: 600,
          color: C.navy,
          letterSpacing: "-0.03em",
          ...rise(f, 52, 70, 16),
        }}
      >
        InPlay
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 620,
          textAlign: "center",
          fontSize: 30,
          color: "#5c6785",
          ...rise(f, 66, 84, 18),
        }}
      >
        Every scene, every choice, measured.
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 840,
          textAlign: "center",
          fontSize: 19,
          color: C.muted,
          letterSpacing: "0.14em",
          ...rise(f, 90, 108, 14),
        }}
      >
        GROUP 6 · IBA6316 / MDS5370
      </div>
    </AbsoluteFill>
  );
};
