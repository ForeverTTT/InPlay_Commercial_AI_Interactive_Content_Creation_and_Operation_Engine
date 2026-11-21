"""内存版端口实现：单元测试和 eval/ 用（工程架构设计 10.1）。不碰数据库。"""
from __future__ import annotations

import asyncio
import uuid

from .contracts.settings import GenerationSettings
from .contracts import (
    STAGE_ORDER,
    CharacterBible,
    CharacterProfile,
    GraphNode,
    GraphPatch,
    PlotOutline,
    SceneContent,
    SkeletonEdge,
    SkeletonNode,
    StoryBrief,
    StoryGraph,
    StreamEvent,
)
from .deps import EngineDeps
from .llm import LLMRouter, LLMSettings, StructuredCaller
from .orchestrator.flags import FeatureFlags
from .ports import CallRecord, ImageMeta
from .tools import graph_rules
from .tools.image import make_image_client
from .tools.moderation import make_moderator
from .tools.patch import apply_patch, skeleton_to_node, unique_key
from .tools.prompts import PromptLibrary


def new_id() -> str:
    return str(uuid.uuid4())


class MemoryStoryStore:
    def __init__(self, idea: str = "", story_id: str | None = None):
        self.story_id = story_id or new_id()
        self.idea = idea
        self.stage = "idea"
        self.briefs: list[StoryBrief] = []
        self.characters: dict[str, CharacterProfile] = {}
        self.locked = False
        self.graph = StoryGraph(story_id=self.story_id)
        self.outlines: list[PlotOutline] = []
        self.calls: list[CallRecord] = []
        self.progress: dict = {}
        self.cancelled = False
        self.avatars: dict[str, str] = {}
        self.generation = GenerationSettings()
        self.treatment: str | None = None
        self.treatment_source: str | None = None

    def _bump(self) -> int:
        self.graph.revision += 1
        return self.graph.revision

    async def load_idea(self, story_id):
        return self.idea

    async def load_settings(self, story_id):
        return self.generation

    async def load_treatment(self, story_id):
        return self.treatment

    async def save_treatment(self, story_id, text, source):
        self.treatment, self.treatment_source = text, source

    async def load_brief(self, story_id):
        return (len(self.briefs), self.briefs[-1]) if self.briefs else None

    async def save_brief(self, story_id, brief, source):
        self.briefs.append(brief)
        return len(self.briefs)

    async def load_characters(self, story_id):
        return CharacterBible(locked=self.locked, characters=sorted(self.characters.values(), key=lambda c: c.sort_order))

    async def insert_characters(self, story_id, profiles, key_ids=None):
        key_to_id = dict(key_ids or {})
        out = []
        for i, p in enumerate(profiles):
            c = p.model_copy(deep=True)
            c.id = key_to_id.get(c.key) or new_id()
            c.sort_order = p.sort_order if key_ids else len(self.characters) + i
            key_to_id[c.key] = c.id
            out.append(c)
        for c in out:
            for r in c.relationships:
                r.target = key_to_id.get(r.target, r.target)
            c.relationships = [r for r in c.relationships if r.target in key_to_id.values() or r.target in self.characters]
            self.characters[c.id] = c
        return sorted(out, key=lambda c: c.sort_order)

    async def update_character(self, character_id, fields, *, only_empty):
        c = self.characters[character_id]
        data = c.model_dump()
        for k, v in fields.items():
            if only_empty and data.get(k):
                continue
            data[k] = v
        self.characters[character_id] = CharacterProfile.model_validate(data)
        return self.characters[character_id]

    async def clear_characters(self, story_id):
        self.characters.clear()

    async def load_graph(self, story_id):
        return self.graph.model_copy(deep=True)

    async def clear_graph(self, story_id):
        self.graph.nodes.clear()
        self.graph.edges.clear()
        return self._bump()

    async def insert_chunk(self, story_id, nodes: list[SkeletonNode], edges: list[SkeletonEdge], key_map, *, make_start=None):
        chars = set(self.characters)
        used = {n.key for n in self.graph.nodes}
        added_nodes = []
        for s in nodes:
            k = unique_key(s.key, used)
            used.add(k)
            n = skeleton_to_node(s, new_id(), k, chars)
            if make_start and s.key == make_start:
                n.is_start = True
            key_map[s.key] = n.id
            self.graph.nodes.append(n)
            added_nodes.append(n)
        patch = GraphPatch(ops=[{"op": "add_edge", "edge": e} for e in edges])
        self.graph, res = apply_patch(self.graph, patch, key_map, new_id, chars)
        return added_nodes, res.added_edges, self._bump()

    async def apply_patch(self, story_id, patch, key_map):
        self.graph, res = apply_patch(self.graph, patch, key_map, new_id, set(self.characters))
        res.revision = self._bump()
        return res

    async def set_knowledge(self, story_id, nodes: list[dict], edges: list[dict]):
        out_n, out_e = [], []
        for d in nodes:
            n = next((x for x in self.graph.nodes if x.id == d["id"]), None)
            if n is not None:
                for k, v in d.items():
                    if k != "id":
                        setattr(n, k, v)
                out_n.append(n.model_copy(deep=True))
        for d in edges:
            e = next((x for x in self.graph.edges if x.id == d["id"]), None)
            if e is not None:
                for k, v in d.items():
                    if k != "id":
                        setattr(e, k, v)
                out_e.append(e.model_copy(deep=True))
        return out_n, out_e, self._bump()

    async def save_outline(self, story_id, outline, brief_version):
        self.outlines.append(outline)
        return len(self.outlines)

    async def set_node_content(self, node_id, scene: SceneContent | None, status):
        n = next(x for x in self.graph.nodes if x.id == node_id)
        if scene is not None:
            n.narration, n.lines, n.mood = scene.narration, scene.lines, scene.mood
            n.choice_setup, n.visual_brief = scene.choice_setup, scene.visual_brief
            if n.image_status in ("ready", "failed") or n.image_status == "none":
                n.image_status = "dirty"
        n.content_status = status
        return n.model_copy(deep=True), self._bump()

    async def set_node_image(self, node_id, asset_id, status):
        n = next(x for x in self.graph.nodes if x.id == node_id)
        n.image_status = status
        if asset_id:
            n.image_url = f"/api/assets/{asset_id}"
        return n.model_copy(deep=True)

    async def set_character_avatar(self, character_id, asset_id):
        c = self.characters[character_id]
        c.avatar_url = f"/api/assets/{asset_id}" if asset_id else None
        return c

    async def advance_stage(self, story_id, to):
        if STAGE_ORDER[to] > STAGE_ORDER[self.stage]:
            self.stage = to
            return True
        return False

    async def update_progress(self, job_id, progress):
        self.progress = progress

    async def is_cancelled(self, job_id):
        return self.cancelled

    async def record_call(self, call):
        self.calls.append(call)


class MemoryAssetStore:
    def __init__(self):
        self.items: dict[str, tuple[str, bytes, ImageMeta]] = {}

    async def save_image(self, story_id, owner_kind, owner_id, data, meta):
        aid = new_id()
        self.items[aid] = ("image/png", data, meta)
        return aid, f"/api/assets/{aid}"

    async def load_image(self, asset_id):
        ct, data, _ = self.items[asset_id]
        return ct, data


class ListEventSink:
    def __init__(self):
        self.events: list[StreamEvent] = []

    async def emit(self, event):
        self.events.append(event)

    def types(self) -> list[str]:
        return [e.type for e in self.events]


def memory_deps(store: MemoryStoryStore, settings: LLMSettings | None = None, flags: FeatureFlags | None = None,
                job_id: str = "job-test") -> EngineDeps:
    settings = settings or LLMSettings(provider="fake", image_provider="fake", moderation_provider="fake",
                                       fake_latency_s=0)
    router = LLMRouter(settings)
    caller = StructuredCaller(router, record=store.record_call, job_id=job_id, story_id=store.story_id)
    images = make_image_client(settings, router.headers)
    if hasattr(images, "latency_s"):
        images.latency_s = 0
    return EngineDeps(store=store, assets=MemoryAssetStore(), events=ListEventSink(), llm=caller, images=images,
                      moderation=make_moderator(settings.moderation_provider, caller), prompts=PromptLibrary(),
                      flags=flags or FeatureFlags(), settings=settings, job_id=job_id, story_id=store.story_id,
                      image_sem=asyncio.Semaphore(16), generation=store.generation)


__all__ = ["GraphNode", "ListEventSink", "MemoryAssetStore", "MemoryStoryStore", "graph_rules", "memory_deps", "new_id"]
