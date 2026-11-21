"""创作接口：me / stories / characters / graph / render / jobs / publish（工程架构设计 8.3）。"""
from __future__ import annotations

from fastapi import APIRouter, Header, Query, Request, Response

from ..core.deps import UserDep, owned_story, story_of_character, story_of_edge, story_of_node
from ..core.errors import AppError
from ..core.identity import Player, remember_nickname
from ..schemas import (
    CharacterIn,
    CharacterPatch,
    EdgeIn,
    EdgePatch,
    FillIn,
    MePatch,
    NodeIn,
    NodePatch,
    PositionsIn,
    PublishIn,
    RevisionIn,
    SettingsIn,
    StoryIn,
    StoryPatch,
    TreatmentIn,
    ValidateIn,
)
from ..services import characters as char_svc
from ..services import graph as graph_svc
from ..services import jobs as job_svc
from ..services import play as play_svc
from ..services import publish as pub_svc
from ..services import stories as story_svc
from ..sse import job_stream

router = APIRouter(prefix="/api")


def P(request: Request):
    return request.app.state.pool


def A(request: Request):
    return request.app.state.arq


# —— me ——
@router.get("/me")
async def me(player: Player = UserDep):
    return {"id": player.id, "nickname": player.nickname, "username": player.username}


@router.patch("/me")
async def patch_me(body: MePatch, request: Request, player: Player = UserDep):
    nick = body.nickname.strip()
    await P(request).execute("update profiles set nickname = $2 where id = $1", player.id, nick)
    remember_nickname(player.id, nick)
    return {"id": player.id, "nickname": nick}


@router.get("/me/stories")
async def my_stories(request: Request, player: Player = UserDep):
    return await story_svc.list_mine(P(request), player.id)


@router.get("/me/plays")
async def my_plays(request: Request, player: Player = UserDep):
    return await play_svc.my_plays(P(request), player.id)


# —— stories ——
@router.post("/stories", status_code=201)
async def create_story(body: StoryIn, request: Request, player: Player = UserDep):
    return await story_svc.create(P(request), A(request), player.id, body.idea, body.settings, body.knowledge)


@router.put("/stories/{sid}/settings")
async def put_settings(sid: str, body: SettingsIn, request: Request, player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return await story_svc.update_settings(P(request), s, body.settings)


@router.put("/stories/{sid}/treatment")
async def put_treatment(sid: str, body: TreatmentIn, request: Request, player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return await story_svc.update_treatment(P(request), s, body.text)


@router.post("/stories/{sid}/treatment/regenerate")
async def regenerate_treatment(sid: str, request: Request, player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return {"job": await story_svc.regenerate_treatment(P(request), A(request), s, player.id)}


@router.get("/stories/{sid}")
async def get_story(sid: str, request: Request, player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return await story_svc.detail(P(request), str(s["id"]))


@router.patch("/stories/{sid}")
async def patch_story(sid: str, body: StoryPatch, request: Request, player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return await story_svc.update(P(request), s, body)


@router.delete("/stories/{sid}", status_code=204)
async def delete_story(sid: str, request: Request, player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    await story_svc.delete(P(request), str(s["id"]))
    return Response(status_code=204)


@router.get("/stories/{sid}/graph")
async def story_graph(sid: str, request: Request, player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return await story_svc.snapshot(P(request), str(s["id"]))


# —— characters ——
@router.post("/stories/{sid}/characters")
async def add_character(sid: str, body: CharacterIn, request: Request, player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return await char_svc.create(P(request), s, body)


@router.patch("/characters/{cid}")
async def patch_character(cid: str, body: CharacterPatch, request: Request, player: Player = UserDep):
    s = await story_of_character(P(request), cid, player)
    return await char_svc.update(P(request), s, cid, body)


@router.delete("/characters/{cid}", status_code=204)
async def delete_character(cid: str, request: Request, player: Player = UserDep):
    s = await story_of_character(P(request), cid, player)
    await char_svc.delete(P(request), s, cid)
    return Response(status_code=204)


@router.post("/characters/{cid}/complete")
async def complete_character(cid: str, request: Request, player: Player = UserDep):
    s = await story_of_character(P(request), cid, player)
    return await char_svc.complete(P(request), A(request), s, cid, player.id)


@router.post("/characters/{cid}/avatar")
async def redraw_avatar(cid: str, request: Request, player: Player = UserDep):
    s = await story_of_character(P(request), cid, player)
    return await char_svc.avatar(P(request), A(request), s, cid, player.id)


@router.post("/stories/{sid}/characters/regenerate")
async def regenerate_characters(sid: str, request: Request, player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return await char_svc.regenerate(P(request), A(request), s, player.id)


@router.post("/stories/{sid}/characters/confirm")
async def confirm_characters(sid: str, request: Request, player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return await char_svc.confirm(P(request), A(request), s, player.id)


# —— graph ——
@router.post("/stories/{sid}/nodes")
async def add_node(sid: str, body: NodeIn, request: Request, player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return await graph_svc.add_node(P(request), s, body)


@router.patch("/nodes/{nid}")
async def patch_node(nid: str, body: NodePatch, request: Request, player: Player = UserDep):
    s = await story_of_node(P(request), nid, player)
    return await graph_svc.update_node(P(request), s, nid, body)


@router.delete("/nodes/{nid}")
async def delete_node(nid: str, request: Request, revision: int = Query(...), player: Player = UserDep):
    s = await story_of_node(P(request), nid, player)
    return await graph_svc.delete_node(P(request), s, nid, revision)


@router.post("/stories/{sid}/edges")
async def add_edge(sid: str, body: EdgeIn, request: Request, player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return await graph_svc.add_edge(P(request), s, body)


@router.patch("/edges/{eid}")
async def patch_edge(eid: str, body: EdgePatch, request: Request, player: Player = UserDep):
    s = await story_of_edge(P(request), eid, player)
    return await graph_svc.update_edge(P(request), s, eid, body)


@router.delete("/edges/{eid}")
async def delete_edge(eid: str, request: Request, revision: int = Query(...), player: Player = UserDep):
    s = await story_of_edge(P(request), eid, player)
    return await graph_svc.delete_edge(P(request), s, eid, revision)


@router.put("/stories/{sid}/positions", status_code=204)
async def positions(sid: str, body: PositionsIn, request: Request, player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    await graph_svc.save_positions(P(request), s, body.positions)
    return Response(status_code=204)


@router.post("/stories/{sid}/graph/validate")
async def validate(sid: str, request: Request, body: ValidateIn | None = None, player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return await graph_svc.validate(P(request), s, (body.mode if body else "full"))


@router.post("/nodes/{nid}/fill")
async def fill_node(nid: str, request: Request, body: FillIn | None = None, player: Player = UserDep):
    s = await story_of_node(P(request), nid, player)
    return await graph_svc.fill(P(request), A(request), s, nid, body.instruction if body else None, player.id)


@router.post("/stories/{sid}/storyline/regenerate")
async def regenerate_storyline(sid: str, request: Request, player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return await graph_svc.regenerate(P(request), A(request), s, player.id)


@router.post("/stories/{sid}/storyline/confirm")
async def confirm_storyline(sid: str, body: RevisionIn, request: Request, player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return await graph_svc.confirm(P(request), A(request), s, body.revision, player.id)


# —— render / jobs ——
@router.post("/stories/{sid}/render")
async def render(sid: str, request: Request, player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    job = await graph_svc.render_dirty(P(request), A(request), s, player.id)
    return job if job else {"job": None}


@router.post("/nodes/{nid}/render")
async def render_node(nid: str, request: Request, player: Player = UserDep):
    s = await story_of_node(P(request), nid, player)
    return await graph_svc.render_node(P(request), A(request), s, nid, player.id)


@router.get("/jobs/{jid}")
async def get_job(jid: str, request: Request, player: Player = UserDep):
    return await job_svc.get(P(request), jid, player.id)


@router.post("/jobs/{jid}/cancel")
async def cancel_job(jid: str, request: Request, player: Player = UserDep):
    return await job_svc.cancel(P(request), jid, player.id)


@router.get("/me/jobs")
async def my_jobs(request: Request, player: Player = UserDep):
    """全站任务中心：进行中的任务和刚结束的任务。"""
    return await job_svc.mine(P(request), player.id)


@router.get("/jobs/{jid}/stream")
async def stream_job(jid: str, request: Request, player: Player = UserDep,
                     last_event_id: str | None = Header(default=None)):
    await job_svc.get(P(request), jid, player.id)
    return await job_stream(request.app.state.redis, request.app.state.settings.redis_prefix, P(request), jid,
                            last_event_id)


@router.get("/stories/{sid}/jobs/active")
async def active_jobs(sid: str, request: Request, player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return await job_svc.active_for_story(P(request), str(s["id"]))


# —— publish ——
@router.post("/stories/{sid}/publish/check")
async def publish_check(sid: str, body: RevisionIn, request: Request, player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return await pub_svc.check(P(request), s, body.revision)


@router.post("/stories/{sid}/publish")
async def publish(sid: str, body: PublishIn, request: Request, player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    if s["characters_locked_at"] is None:
        raise AppError("stage_not_allowed", "还不能发布")
    return await pub_svc.publish(P(request), s, body, request.app.state.settings.public_origin)


@router.get("/stories/{sid}/versions")
async def versions(sid: str, request: Request, player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return await pub_svc.versions(P(request), str(s["id"]))
