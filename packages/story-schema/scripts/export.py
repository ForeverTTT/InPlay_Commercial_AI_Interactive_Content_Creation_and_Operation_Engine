"""contracts → schema/contracts.schema.json + ts/limits.ts（工程架构设计 5.9）。

运行：uv run python packages/story-schema/scripts/export.py，然后 pnpm --filter @inplay/story-schema gen 生成 TS 类型。
CI / 提交前检查：导出后 git diff --exit-code packages/story-schema 必须为空。
"""
import json
from pathlib import Path

from pydantic.json_schema import models_json_schema

from inplay_engine import contracts as c

ROOT = Path(__file__).resolve().parent.parent
MODELS = [
    c.StoryBrief, c.CharacterProfile, c.CharacterBible, c.PlotOutline, c.GraphNode, c.GraphEdge, c.StoryGraph,
    c.DialogueLine, c.SceneContent, c.VisualBrief, c.Issue, c.ValidationReport, c.PublishedGraph,
    c.BriefReady, c.CharacterAdded, c.CharacterUpdated, c.AvatarReady, c.NodeAdded, c.EdgeAdded, c.NodeRemoved,
    c.EdgeRemoved, c.NodeContent, c.ImageReady, c.Validation, c.Progress, c.StageChanged, c.JobError, c.JobDone,
    c.TreatmentReady, c.GenerationSettings, c.StoryTreatment,
]


def main():
    _, top = models_json_schema([(m, "serialization") for m in MODELS], by_alias=True, title="InPlayContracts")
    defs = top.get("$defs", {})
    schema = {
        "$schema": "http://json-schema.org/draft-07/schema#",
        "title": "InPlayContracts",
        "type": "object",
        "properties": {m.__name__: {"$ref": f"#/$defs/{m.__name__}"} for m in MODELS},
        "$defs": defs,
    }
    (ROOT / "schema").mkdir(exist_ok=True)
    (ROOT / "schema" / "contracts.schema.json").write_text(json.dumps(schema, ensure_ascii=False, indent=2) + "\n",
                                                           encoding="utf-8")
    limits = json.dumps(c.Limits.as_dict(), ensure_ascii=False, indent=2)
    stages = json.dumps(list(c.STAGE_ORDER), ensure_ascii=False)
    (ROOT / "ts").mkdir(exist_ok=True)
    (ROOT / "ts" / "limits.ts").write_text(
        "// 自动生成：packages/story-schema/scripts/export.py（来自 inplay_engine.contracts.limits / enums）\n"
        f"export const LIMITS = {limits} as const;\n\n"
        f"export const STAGES = {stages} as const;\n", encoding="utf-8")
    print(f"exported {len(defs)} definitions")


if __name__ == "__main__":
    main()
