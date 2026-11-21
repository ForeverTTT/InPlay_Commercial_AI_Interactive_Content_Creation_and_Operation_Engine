"""数据库行 → 契约对象的映射（只做映射，不生成迁移；迁移在 db/migrations）。

所有列表类查询都不能选 assets.data（图片二进制），见数据库设计第 13 节。
"""
from __future__ import annotations

from inplay_engine.contracts import CharacterProfile, GraphEdge, GraphNode, Point, Relation

# 节点和边的列：在 SQL 里用 json_build_object 组装，一次往返拿到整张图
NODE_JSON = """json_build_object(
  'id', n.id, 'key', n.key, 'title', n.title, 'summary', n.summary, 'act_ref', n.act_ref, 'beat_ref', n.beat_ref,
  'narration', n.narration, 'lines', n.lines, 'character_ids', n.character_ids, 'mood', n.mood,
  'choice_setup', n.choice_setup, 'visual_brief', n.visual_brief, 'is_start', n.is_start, 'is_ending', n.is_ending,
  'ending_type', n.ending_type, 'content_status', n.content_status, 'image_status', n.image_status,
  'image_asset_id', n.image_asset_id, 'source', n.source, 'pos_x', n.pos_x, 'pos_y', n.pos_y,
  'created_at', n.created_at, 'point_ids', n.point_ids, 'citations', n.citations, 'interaction', n.interaction,
  'is_gameover', n.is_gameover, 'ending_reason', n.ending_reason, 'ending_citation', n.ending_citation)"""

EDGE_JSON = """json_build_object(
  'id', e.id, 'key', e.key, 'from_node', e.from_node, 'to_node', e.to_node, 'label', e.label,
  'sort_order', e.sort_order, 'source', e.source, 'assessment', e.assessment, 'quote_ref', e.quote_ref,
  'condition', e.condition)"""

CHAR_JSON = """json_build_object(
  'id', c.id, 'key', c.key, 'name', c.name, 'role', c.role, 'narrative_function', c.narrative_function,
  'personality', c.personality, 'motivation', c.motivation, 'secret', c.secret, 'speech_style', c.speech_style,
  'relationships', c.relationships, 'bio', c.bio, 'appearance', c.appearance, 'is_user_created', c.is_user_created,
  'sort_order', c.sort_order, 'avatar_asset_id', c.avatar_asset_id)"""


def asset_url(asset_id) -> str | None:
    return f"/api/assets/{asset_id}" if asset_id else None


def node_from(d: dict) -> GraphNode:
    pos = Point(x=d["pos_x"], y=d["pos_y"]) if d.get("pos_x") is not None and d.get("pos_y") is not None else None
    return GraphNode(
        id=str(d["id"]), key=d["key"], title=d["title"], summary=d.get("summary"), act_ref=d.get("act_ref"),
        beat_ref=d.get("beat_ref"), narration=d.get("narration"), lines=d.get("lines") or [],
        character_ids=[str(c) for c in (d.get("character_ids") or [])], mood=d.get("mood"),
        choice_setup=d.get("choice_setup"), visual_brief=d.get("visual_brief"), is_start=d["is_start"],
        is_ending=d["is_ending"], ending_type=d.get("ending_type"), content_status=d["content_status"],
        image_status=d["image_status"], image_url=asset_url(d.get("image_asset_id")), source=d.get("source", "ai"),
        pos=pos, point_ids=[str(p) for p in (d.get("point_ids") or [])], citations=d.get("citations") or [],
        interaction=d.get("interaction"), is_gameover=bool(d.get("is_gameover")), ending_reason=d.get("ending_reason"),
        ending_citation=d.get("ending_citation"),
    )


def edge_from(d: dict) -> GraphEdge:
    return GraphEdge(id=str(d["id"]), key=d["key"], from_node=str(d["from_node"]), to_node=str(d["to_node"]),
                     label=d["label"], sort_order=d.get("sort_order") or 0, source=d.get("source", "ai"),
                     assessment=d.get("assessment"), quote_ref=d.get("quote_ref"), condition=d.get("condition"))


def character_from(d: dict) -> CharacterProfile:
    return CharacterProfile(
        id=str(d["id"]), key=d["key"], name=d["name"], role=d["role"], narrative_function=d["narrative_function"],
        personality=list(d.get("personality") or []), motivation=d.get("motivation") or "", secret=d.get("secret"),
        speech_style=d.get("speech_style") or "",
        relationships=[Relation(target=str(r.get("target") or r.get("target_id")), relation=r.get("relation", ""))
                       for r in (d.get("relationships") or [])],
        bio=d.get("bio") or "", appearance=d.get("appearance") or "", is_user_created=d.get("is_user_created", False),
        avatar_url=asset_url(d.get("avatar_asset_id")), sort_order=d.get("sort_order") or 0,
    )
