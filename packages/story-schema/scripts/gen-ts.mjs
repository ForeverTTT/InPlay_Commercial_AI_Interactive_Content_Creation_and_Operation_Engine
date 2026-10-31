// schema/contracts.schema.json → ts/contracts.ts（json-schema-to-typescript），再写 ts/index.ts 汇总导出
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compile } from "json-schema-to-typescript";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const schema = JSON.parse(fs.readFileSync(path.join(ROOT, "schema", "contracts.schema.json"), "utf8"));

const ts = await compile(schema, "InPlayContracts", {
  bannerComment: "// 自动生成：pnpm --filter @inplay/story-schema gen（来源 inplay_engine.contracts），不要手改",
  additionalProperties: false,
  declareExternallyReferenced: true,
  unreachableDefinitions: true,
  style: { singleQuote: false, printWidth: 120 },
});
fs.writeFileSync(path.join(ROOT, "ts", "contracts.ts"), ts);

const events = ["BriefReady", "TreatmentReady", "CharacterAdded", "CharacterUpdated", "AvatarReady", "NodeAdded", "EdgeAdded", "NodeRemoved",
  "EdgeRemoved", "NodeContent", "ImageReady", "Validation", "Progress", "StageChanged", "JobError", "JobDone"];
fs.writeFileSync(path.join(ROOT, "ts", "index.ts"),
  `// 自动生成：pnpm --filter @inplay/story-schema gen
export * from "./contracts";
export * from "./limits";
import type { ${events.join(", ")} } from "./contracts";

/** 流式事件（工程架构设计 5.8），用 type 区分 */
export type StreamEvent = ${events.join(" | ")};
`);
console.log("generated ts/contracts.ts and ts/index.ts");
