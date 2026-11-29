import React from "react";
import {
  AbsoluteFill,
  Audio,
  Composition,
  Sequence,
  staticFile,
} from "remotion";
import { S01Brand, S02TwoViews, S03Writer, S04Casting, S05StoryMap, S06Publish, S07NowPlaying, S08Decision } from "./shotsA";
import {
  S09Ending,
  S10Bridge,
  S11Dashboard,
  S12Report,
  S13WeakPoints,
  S14RiskPaths,
  S15Knowledge,
  S16Closing,
} from "./shotsB";

export const FPS = 30;
export const DURATION = 2700;

/** Exact frame positions from the v4 storyboard. */
const SHOTS = [
  { from: 0, dur: 120, C: S01Brand },
  { from: 120, dur: 90, C: S02TwoViews },
  { from: 210, dur: 180, C: S03Writer },
  { from: 390, dur: 180, C: S04Casting },
  { from: 570, dur: 210, C: S05StoryMap },
  { from: 780, dur: 150, C: S06Publish },
  { from: 930, dur: 120, C: S07NowPlaying },
  { from: 1050, dur: 210, C: S08Decision },
  { from: 1260, dur: 180, C: S09Ending },
  { from: 1440, dur: 120, C: S10Bridge },
  { from: 1560, dur: 180, C: S11Dashboard },
  { from: 1740, dur: 210, C: S12Report },
  { from: 1950, dur: 180, C: S13WeakPoints },
  { from: 2130, dur: 210, C: S14RiskPaths },
  { from: 2340, dur: 180, C: S15Knowledge },
  { from: 2520, dur: 180, C: S16Closing },
];

/** SFX pinned to exact frames — click on every simulated button press. */
const SFX: { name: string; at: number }[] = [
  { name: "whoosh.wav", at: 6 },     // opening light sweep
  { name: "whoosh.wav", at: 112 },   // match cut into two views
  { name: "whoosh.wav", at: 202 },   // into writer's room
  { name: "click.wav", at: 332 },    // START CREATING
  { name: "riser.wav", at: 352 },    // AI generation begin
  { name: "click.wav", at: 398 },    // into casting
  { name: "tick.wav", at: 450 },     // character hover
  { name: "sparkle.wav", at: 520 },  // cast approved
  { name: "click.wav", at: 578 },    // into story map
  { name: "riser.wav", at: 600 },    // storyline building
  { name: "sparkle.wav", at: 700 }, // structure valid
  { name: "click.wav", at: 788 },    // into publish
  { name: "click.wav", at: 824 },    // publish story
  { name: "sparkle.wav", at: 860 },  // story live
  { name: "click.wav", at: 972 },    // START STORY (button visible from frame 966)
  { name: "whoosh.wav", at: 1042 },  // cut into decision scene (frame 1050)
  { name: "tick.wav", at: 1228 },    // choice hover/select (soft tick per storyboard)
  { name: "sparkle.wav", at: 1290 }, // ending title
  { name: "whoosh.wav", at: 1450 },  // data node flight
  { name: "click.wav", at: 1568 },   // dashboard tab
  { name: "tick.wav", at: 1620 },    // metric count
  { name: "click.wav", at: 1748 },   // report tab
  { name: "click.wav", at: 1842 },   // generate analysis
  { name: "sparkle.wav", at: 1856 }, // AI summary ready
  { name: "impact.wav", at: 1996 },  // weak point highlight
  { name: "click.wav", at: 2138 },   // risk paths tab
  { name: "click.wav", at: 2348 },   // knowledge base tab
  { name: "click.wav", at: 2420 },   // point detail
  { name: "whoosh.wav", at: 2524 },  // lines converge
  { name: "resolve.wav", at: 2560 }, // closing resolve
];

const Video: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: "#F3F5F9" }}>
      {/* Background music, full length */}
      <Audio src={staticFile("audio/bgm.wav")} volume={0.55} />

      {/* 16 shots */}
      {SHOTS.map((s, i) => (
        <Sequence key={i} from={s.from} durationInFrames={s.dur} premountFor={30}>
          <s.C />
        </Sequence>
      ))}

      {/* Sound effects pinned to frames */}
      {SFX.map((s, i) => (
        <Sequence key={`sfx-${i}`} from={s.at} durationInFrames={75}>
          <Audio src={staticFile(`audio/${s.name}`)} volume={0.85} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};

export const MyComposition = () => (
  <Composition
    id="MyComp"
    component={Video}
    durationInFrames={DURATION}
    fps={FPS}
    width={1920}
    height={1080}
  />
);
