// 产品介绍片（约 71 秒）：13 个镜头按 timeline.json 排列；英文配音 + 英文字幕；背景音乐在配音时自动压低
import React from "react";
import { AbsoluteFill, Audio, Composition, Sequence, staticFile, useCurrentFrame } from "remotion";
import { S1Pain, S2Turn, S3Brand, S4Scenes } from "./shots1";
import { S5Create, S6Map, S7Edit } from "./shots2";
import { S8Play, S9Verdict } from "./shots3";
import { S10Knowledge, S11Flow, S12Report, S13Close } from "./shots4";
import { Fonts, FPS, p, shotT, Subtitles, TL, wordAt } from "./theme";

const SHOTS: React.FC[] = [S1Pain, S2Turn, S3Brand, S4Scenes, S5Create, S6Map, S7Edit, S8Play, S9Verdict, S10Knowledge, S11Flow, S12Report, S13Close];

/** 音效：镜头内的相对帧 */
function sfx(): { name: string; at: number; vol?: number }[] {
  const at = (n: number, rel: number) => shotT(n).from + Math.max(0, Math.round(rel));
  const w = wordAt;
  const s5cast = w(5, "casts", 150);
  const list = [
    { name: "tick", at: at(1, w(1, "read")) }, { name: "tick", at: at(1, w(1, "signed")) }, { name: "impact", at: at(1, w(1, "passed")), vol: 0.45 },
    { name: "whoosh", at: at(2, 2) }, { name: "impact", at: at(2, 22), vol: 0.55 }, { name: "tick", at: at(2, 70) },
    { name: "sparkle", at: at(3, 8) },
    { name: "tick", at: at(4, w(4, "onboarding")) }, { name: "tick", at: at(4, w(4, "city")) }, { name: "tick", at: at(4, w(4, "brand")) }, { name: "whoosh", at: at(4, shotT(4).frames - 30) },
    { name: "click", at: at(5, w(5, "attach") - 6) }, { name: "click", at: at(5, w(5, "policies")) }, { name: "click", at: at(5, w(5, "ai") - 6) }, { name: "riser", at: at(5, w(5, "ai")), vol: 0.5 },
    ...[0, 1, 2, 3, 4].map((i) => ({ name: "tick", at: at(5, s5cast + i * 6), vol: 0.5 })),
    { name: "whoosh", at: at(6, w(6, "act", 40, 0) - 6), vol: 0.5 }, { name: "whoosh", at: at(6, w(6, "act", 56, 1) - 6), vol: 0.5 }, { name: "sparkle", at: at(6, w(6, "paints") + 48) },
    { name: "click", at: at(7, 26) }, { name: "click", at: at(7, w(7, "playtesting")) },
    { name: "whoosh", at: at(8, 0) }, { name: "click", at: at(8, w(8, "live") - 10) }, { name: "tick", at: at(8, w(8, "every") - 4) },
    { name: "click", at: at(9, 3) }, { name: "impact", at: at(9, 16), vol: 0.6 }, { name: "sparkle", at: at(9, shotT(9).frames - 28) },
    { name: "whoosh", at: at(10, w(10, "upload")) }, { name: "tick", at: at(10, w(10, "knowledge")) }, { name: "click", at: at(10, w(10, "source") - 9) },
    { name: "tick", at: at(11, 6) }, { name: "whoosh", at: at(11, w(11, "paths") - 10), vol: 0.5 }, { name: "impact", at: at(11, w(11, "drop")), vol: 0.4 },
    { name: "click", at: at(12, w(12, "suggests") - 10) }, { name: "sparkle", at: at(12, w(12, "suggests") + 8) },
    { name: "whoosh", at: at(13, 0) }, { name: "resolve", at: at(13, w(13, "inplay") - 12) },
  ];
  return list;
}

/** 背景音乐音量：配音时压低到 0.16，没有配音时 0.5，切换有 8 帧过渡 */
function bgmVolume(f: number) {
  let v = 0.5;
  for (const s of TL.shots) {
    const a = s.vo.from, b = s.vo.from + Math.round(s.vo.speech * FPS);
    const t = Math.min(p(f, a - 8, a), 1 - p(f, b, b + 8));
    v = Math.min(v, 0.5 - 0.34 * Math.max(0, t));
  }
  const end = TL.total;
  return v * (1 - p(f, end - 20, end)) * p(f, 0, 6);
}

const ShotWrap: React.FC<{ n: number; C: React.FC }> = ({ n, C }) => {
  const f = useCurrentFrame();
  // 浅色界面之间的切换加 5 帧淡入，避免硬切太跳
  const fade = [3, 5, 6, 7, 10, 11, 12].includes(n) ? p(f, 0, 5) : 1;
  return (
    <AbsoluteFill style={{ opacity: fade }}>
      <C />
      <Subtitles n={n} f={f} />
    </AbsoluteFill>
  );
};

const Intro: React.FC = () => (
  <AbsoluteFill style={{ background: "#000" }}>
    <Fonts />
    <Audio src={staticFile("audio/bgm.wav")} volume={bgmVolume} />
    {TL.shots.map((s, i) => (
      <Sequence key={s.shot} from={s.from} durationInFrames={s.frames} premountFor={30}>
        <ShotWrap n={s.shot} C={SHOTS[i]} />
      </Sequence>
    ))}
    {TL.shots.map((s) => (
      <Sequence key={`vo${s.shot}`} from={s.vo.from} durationInFrames={Math.round(s.vo.speech * FPS) + 20}>
        <Audio src={staticFile(s.vo.src)} volume={1} />
      </Sequence>
    ))}
    {sfx().map((s, i) => (
      <Sequence key={`sfx${i}`} from={s.at} durationInFrames={60}>
        <Audio src={staticFile(`audio/${s.name}.wav`)} volume={s.vol ?? 0.65} />
      </Sequence>
    ))}
  </AbsoluteFill>
);

export const IntroComposition = () => (
  <Composition id="Intro" component={Intro} durationInFrames={TL.total} fps={FPS} width={1920} height={1080} />
);
