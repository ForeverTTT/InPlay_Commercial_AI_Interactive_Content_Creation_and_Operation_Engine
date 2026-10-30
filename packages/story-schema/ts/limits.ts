// 自动生成：packages/story-schema/scripts/export.py（来自 inplay_engine.contracts.limits / enums）
export const LIMITS = {
  "IDEA_MIN": 5,
  "IDEA_MAX": 500,
  "TITLE_MAX": 30,
  "LOGLINE_MAX": 80,
  "NICKNAME_MAX": 20,
  "NODE_TITLE_MAX": 30,
  "NARRATION_MAX": 600,
  "LINES_PER_NODE_MAX": 12,
  "LINE_TEXT_MAX": 120,
  "CHOICE_LABEL_MAX": 40,
  "CHARACTERS_MIN": 2,
  "CHARACTERS_MAX": 6,
  "OUT_DEGREE_MIN": 2,
  "OUT_DEGREE_MAX": 4,
  "ENDINGS_MIN_ERROR": 2,
  "NODES_RANGE": [
    12,
    20
  ],
  "ENDINGS_RANGE": [
    3,
    5
  ],
  "DEPTH_RANGE": [
    4,
    7
  ],
  "EVENT_BATCH_MAX": 50,
  "REF_IMAGES_MAX": 4
} as const;

export const STAGES = ["idea", "characters", "characters_locked", "storyline", "storyline_confirmed", "rendered", "published"] as const;
