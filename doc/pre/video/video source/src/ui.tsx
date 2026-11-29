import React from "react";
import { AbsoluteFill, Img, interpolate, staticFile } from "remotion";

export const C = {
  bg: "#F3F5F9",
  navy: "#141B2D",
  blue: "#5B84F5",
  ice: "#E7ECF4",
  purple: "#C4B6FF",
  sky: "#9CCFFB",
  green: "#4F9578",
  red: "#C0625F",
  muted: "#7A8396",
  line: "#E4E8F0",
  dark: "#0B1020",
  darkInk: "#060A16",
  paper: "#FBFCFE",
};

export const p = (f: number, a: number, b: number) =>
  interpolate(f, [a, b], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

export const ease = (t: number) =>
  t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const rise = (f: number, a: number, b: number, d = 20) => ({
  opacity: p(f, a, b),
  transform: `translateY(${lerp(d, 0, ease(p(f, a, b)))}px)`,
});

export const count = (f: number, a: number, b: number, to: number, from = 0) =>
  Math.round(lerp(from, to, ease(p(f, a, b))));

export const img = (name: string) => staticFile(`shots/${name}`);

/** Real product screenshot used as a frosted backdrop so Chinese UI reads as texture, not text. */
export const RealShot: React.FC<{
  name: string;
  frame?: number;
  from?: number;
  to?: number;
  zoomFrom?: number;
  zoomTo?: number;
  frost?: number;
  dark?: boolean;
  position?: string;
}> = ({
  name,
  frame = 0,
  from = 0,
  to = 60,
  zoomFrom = 1,
  zoomTo = 1.05,
  frost = 0.84,
  dark = false,
  position = "center center",
}) => {
  const s = lerp(zoomFrom, zoomTo, p(frame, from, to));
  return (
    <AbsoluteFill style={{ background: dark ? C.darkInk : C.bg, overflow: "hidden" }}>
      <Img
        src={img(name)}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          objectPosition: position,
          transform: `scale(${s})`,
          filter: dark ? "blur(0.4px) saturate(1.05)" : "blur(1px) saturate(0.9)",
        }}
      />
      <AbsoluteFill
        style={{
          background: dark
            ? "linear-gradient(180deg,rgba(6,10,22,.72) 0%,rgba(6,10,22,.88) 55%,rgba(6,10,22,.96) 100%)"
            : `rgba(243,245,249,${frost})`,
        }}
      />
    </AbsoluteFill>
  );
};

export const Typewriter: React.FC<{
  text: string;
  frame: number;
  start: number;
  end: number;
  style?: React.CSSProperties;
  caret?: boolean;
}> = ({ text, frame, start, end, style, caret = true }) => {
  const n = Math.floor(p(frame, start, end) * text.length);
  const done = frame >= end;
  return (
    <div style={style}>
      {text.slice(0, n)}
      {caret && !done && (
        <span
          style={{
            display: "inline-block",
            width: 3,
            height: "1em",
            background: C.sky,
            marginLeft: 3,
            verticalAlign: "-0.12em",
          }}
        />
      )}
    </div>
  );
};

export const Cursor: React.FC<{
  frame: number;
  appear: number;
  path: [number, number, number, number, number, number];
}> = ({ frame, appear, path }) => {
  const t = ease(p(frame, path[0], path[1]));
  const x = lerp(path[2], path[3], t);
  const y = lerp(path[4], path[5], t);
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: 32,
        height: 32,
        opacity: p(frame, appear, appear + 8),
        zIndex: 30,
      }}
    >
      <svg viewBox="0 0 30 30" width="32" height="32">
        <path
          d="M3 2 L3 25 L10 19 L15 29 L20 27 L15 17 L25 16 Z"
          fill="#fff"
          stroke={C.navy}
          strokeWidth="1.6"
        />
      </svg>
    </div>
  );
};

export const Kicker: React.FC<{
  children: React.ReactNode;
  style?: React.CSSProperties;
}> = ({ children, style }) => (
  <div
    style={{
      fontSize: 20,
      letterSpacing: "0.14em",
      color: C.blue,
      fontWeight: 600,
      ...style,
    }}
  >
    {children}
  </div>
);

export const Title: React.FC<{
  children: React.ReactNode;
  style?: React.CSSProperties;
}> = ({ children, style }) => (
  <div
    style={{
      fontSize: 64,
      color: C.navy,
      fontWeight: 600,
      letterSpacing: "-0.02em",
      lineHeight: 1.15,
      ...style,
    }}
  >
    {children}
  </div>
);

export const DemoNote: React.FC = () => (
  <div
    style={{
      position: "absolute",
      right: 40,
      bottom: 30,
      fontSize: 17,
      color: "#8a93a8",
      letterSpacing: "0.05em",
      zIndex: 25,
    }}
  >
    Illustrative demo data
  </div>
);

export const LogoMark: React.FC<{ size?: number }> = ({ size = 120 }) => (
  <svg viewBox="0 0 120 120" width={size} height={size}>
    <circle cx="60" cy="60" r="52" fill="none" stroke={C.blue} strokeWidth="3" opacity="0.5" />
    <circle cx="60" cy="60" r="34" fill="none" stroke={C.purple} strokeWidth="3" />
    <circle cx="60" cy="60" r="16" fill={C.blue} />
    <circle cx="60" cy="60" r="6" fill="#fff" />
  </svg>
);

export const BrandBackdrop: React.FC = () => (
  <AbsoluteFill
    style={{
      background: "linear-gradient(135deg,#FFFFFF 0%,#D0DCF7 52%,#F4F6F9 100%)",
    }}
  >
    <div
      style={{
        position: "absolute",
        width: 900,
        height: 900,
        left: -160,
        top: -260,
        borderRadius: "50%",
        background: C.purple,
        filter: "blur(90px)",
        opacity: 0.5,
      }}
    />
    <div
      style={{
        position: "absolute",
        width: 760,
        height: 760,
        right: -160,
        bottom: -260,
        borderRadius: "50%",
        background: C.sky,
        filter: "blur(90px)",
        opacity: 0.5,
      }}
    />
  </AbsoluteFill>
);

export const StatCard: React.FC<{
  label: string;
  value: string;
  tone?: "ok" | "warn" | "normal";
  style?: React.CSSProperties;
}> = ({ label, value, tone = "normal", style }) => (
  <div
    style={{
      background: "rgba(255,255,255,.94)",
      border: `1px solid ${C.line}`,
      borderRadius: 14,
      padding: "22px 26px",
      minHeight: 140,
      boxShadow: "0 8px 28px rgba(22,27,45,.06)",
      ...style,
    }}
  >
    <div style={{ fontSize: 19, color: C.muted, letterSpacing: "0.03em" }}>{label}</div>
    <div
      style={{
        fontSize: 58,
        fontWeight: 600,
        marginTop: 8,
        letterSpacing: "-0.02em",
        color: tone === "ok" ? C.green : tone === "warn" ? C.red : C.navy,
      }}
    >
      {value}
    </div>
  </div>
);

export const Divider: React.FC<{ width: number; style?: React.CSSProperties }> = ({
  width,
  style,
}) => (
  <div
    style={{
      height: 1,
      width,
      background: "#c7d3ef",
      ...style,
    }}
  />
);
