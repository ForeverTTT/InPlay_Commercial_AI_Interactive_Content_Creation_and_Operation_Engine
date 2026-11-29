// 渲染预览帧：node scripts/stills.mjs 30 200 ...（帧号）；输出到 out/stills/
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "out", "stills");
fs.mkdirSync(out, { recursive: true });
const frames = process.argv.slice(2).map(Number);
const browserExecutable = "C:/Program Files/Google/Chrome/Application/chrome.exe";

const serveUrl = await bundle({ entryPoint: path.join(root, "src", "index.ts"), publicDir: path.join(root, "public") });
const composition = await selectComposition({ serveUrl, id: "Intro", browserExecutable });
for (const frame of frames) {
  const file = path.join(out, `f${String(frame).padStart(4, "0")}.png`);
  await renderStill({ serveUrl, composition, frame, output: file, browserExecutable, scale: 0.5 });
  console.log("ok", frame);
}
