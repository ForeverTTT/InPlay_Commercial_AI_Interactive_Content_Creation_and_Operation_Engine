"""枚举（工程架构设计 5.1）。和数据库枚举一一对应。"""
from typing import Literal, get_args

StoryStage = Literal[
    "idea", "characters", "characters_locked", "storyline", "storyline_confirmed", "rendered", "published"
]
STAGE_ORDER: dict[str, int] = {s: i for i, s in enumerate(get_args(StoryStage))}

Visibility = Literal["public", "unlisted", "delisted"]
EndingType = Literal["good", "neutral", "bad"]
ContentStatus = Literal["empty", "writing", "ready", "failed"]
ImageStatus = Literal["none", "dirty", "rendering", "ready", "failed"]
ItemSource = Literal["ai", "user"]
NarrativeFunction = Literal["protagonist", "ally", "antagonist", "mentor", "foil", "other"]
JobSystem = Literal[
    "intent_characters", "storyline", "visual", "complete_character", "avatar", "fill_node", "render_node", "treatment", "kb_index", "report"
]
BULK_SYSTEMS: tuple[str, ...] = ("intent_characters", "storyline", "visual")
JobStatus = Literal["queued", "running", "done", "failed", "cancelled"]
PlaySource = Literal["community", "link", "direct"]
SessionStatus = Literal["playing", "completed", "abandoned", "dropped"]
PlayEventType = Literal["session_start", "node_enter", "choice", "node_exit", "ending_reach", "heartbeat"]


def stage_at_least(stage: str, target: str) -> bool:
    return STAGE_ORDER[stage] >= STAGE_ORDER[target]
