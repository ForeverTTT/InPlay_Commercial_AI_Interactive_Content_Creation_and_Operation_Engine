"""community / play / assets / analytics / health（工程架构设计 8.3）。"""
from __future__ import annotations

import asyncpg
from fastapi import APIRouter, Query, Request, Response

from ..core.deps import OptionalUserDep, OptionalVisitorDep, UserDep, VisitorDep, owned_story
from ..core.errors import AppError
from ..core.identity import Player
from ..schemas import EndIn, EventsIn, SessionIn
from ..services import assets as asset_svc
from ..services import community as com_svc
from ..services import metrics
from ..services import play as play_svc

router = APIRouter(prefix="/api")


def P(request: Request):
    return request.app.state.pool


# —— community ——
@router.get("/community/stories")
async def community(request: Request, response: Response, sort: str = "new", cursor: int = 0,
                    limit: int = Query(20, ge=1, le=50)):
    # 不让浏览器缓存：删除、下架、新发布要马上在社区和首页体现（以前 max-age=30，删掉的故事还会显示半分钟）
    response.headers["Cache-Control"] = "no-store"
    return await com_svc.list_stories(P(request), "hot" if sort == "hot" else "new", max(0, cursor), limit)


@router.get("/community/stories/{sid}")
async def community_story(sid: str, request: Request):
    return await com_svc.get(P(request), sid)


# —— play ——
@router.get("/play/{sid}")
async def playable(sid: str, request: Request, player: Player = VisitorDep):
    return await play_svc.playable(P(request), sid, player.id)


@router.get("/play/{sid}/endings")
async def ending_shares(sid: str, request: Request, response: Response):
    """结局占比：公开的汇总数字，不需要身份。"""
    response.headers["Cache-Control"] = "max-age=60"
    return await play_svc.ending_shares(P(request), sid)


@router.get("/play/{sid}/progress")
async def progress(sid: str, request: Request, player: Player | None = OptionalVisitorDep):
    """这个玩家在这个故事里已解锁的结局（换设备登录后也能看到）。"""
    return await play_svc.progress(P(request), sid, player.id if player else None)


@router.post("/play/sessions", status_code=201)
async def start_session(body: SessionIn, request: Request, player: Player = VisitorDep):
    return {"session_id": await play_svc.start(P(request), body, player.id)}


@router.post("/play/sessions/{sid}/events")
async def events(sid: str, body: EventsIn, request: Request, player: Player = VisitorDep):
    """sendBeacon 也会带上同源 cookie，身份一律取自 cookie（登录会话或访客 cookie）。"""
    return await play_svc.ingest(P(request), sid, player.id, body.events)


@router.post("/play/sessions/{sid}/end", status_code=204)
async def end_session(sid: str, body: EndIn, request: Request, player: Player = VisitorDep):
    await play_svc.end(P(request), sid, player.id, body.reason)
    return Response(status_code=204)


# —— assets ——
@router.get("/assets/{aid}")
async def asset(aid: str, request: Request, user: Player | None = OptionalUserDep):
    """已发布且没下架的故事里的图片任何人都能看（长期缓存）；草稿里的图片只有作者本人能看。"""
    try:
        got = await asset_svc.get(P(request), aid)
    except (ValueError, asyncpg.DataError):
        got = None
    if got is None:
        raise AppError("not_found", "找不到这张图片")
    ct, data, owner_id, public = got
    if not public and (user is None or user.id != owner_id):
        raise AppError("not_found", "找不到这张图片")
    cache = "public, max-age=31536000, immutable" if public else "private, max-age=3600"
    return Response(content=data, media_type=ct, headers={"Cache-Control": cache})


# —— analytics（只能看自己的作品） ——
@router.get("/analytics/overview")
async def overview(request: Request, player: Player = UserDep):
    return await metrics.overview(P(request), player.id)


@router.get("/analytics/stories/{sid}/summary")
async def summary(sid: str, request: Request, version: str | None = None, range: str = "all",
                  player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return await metrics.summary(P(request), s, version, range)


@router.get("/analytics/stories/{sid}/trend")
async def trend(sid: str, request: Request, version: str | None = None, range: str = "7d", player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return await metrics.trend(P(request), s, version, range)


@router.get("/analytics/stories/{sid}/edges")
async def edges(sid: str, request: Request, version: str | None = None, range: str = "all", sort: str | None = None,
                from_node: str | None = None, player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return await metrics.edges(P(request), s, version, range, sort, from_node)


@router.get("/analytics/stories/{sid}/edges/{eid}/trend")
async def edge_trend(sid: str, eid: str, request: Request, version: str | None = None, range: str = "30d",
                     player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return await metrics.edge_trend(P(request), s, eid, version, range)


@router.get("/analytics/stories/{sid}/nodes")
async def nodes(sid: str, request: Request, version: str | None = None, range: str = "all", player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return await metrics.nodes(P(request), s, version, range)


@router.get("/analytics/stories/{sid}/map")
async def map_view(sid: str, request: Request, version: str | None = None, range: str = "all",
                   player: Player = UserDep):
    s = await owned_story(P(request), sid, player)
    return await metrics.map_view(P(request), s, version, range)


# —— 运行模式：前端据此显示"离线示例模式"角标 ——
@router.get("/meta")
async def meta(request: Request):
    llm = request.app.state.settings.llm
    return {"llm": llm.provider, "image": llm.image_provider, "real": llm.provider != "fake" and llm.image_provider != "fake"}


# —— health ——
@router.get("/healthz")
async def healthz(request: Request, response: Response):
    out = {"db": "ok", "redis": "ok", "version": "0.1.0"}
    try:
        await P(request).fetchval("select 1")
    except Exception as e:
        out["db"] = f"error: {type(e).__name__}"
    try:
        await request.app.state.redis.ping()
    except Exception as e:
        out["redis"] = f"error: {type(e).__name__}"
    if out["db"] != "ok" or out["redis"] != "ok":
        response.status_code = 503
    return out
