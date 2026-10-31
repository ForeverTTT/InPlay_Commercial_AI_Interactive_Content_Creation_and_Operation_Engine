"""FastAPI 依赖：连接池、Redis、作品所有权检查（工程架构设计 8.1）。"""
from __future__ import annotations

import asyncpg
from fastapi import Depends, Request

from .errors import not_found
from .identity import Player, current_user, current_visitor, optional_user, optional_visitor


def pool(request: Request) -> asyncpg.Pool:
    return request.app.state.pool


def redis(request: Request):
    return request.app.state.redis


def arq(request: Request):
    return request.app.state.arq


async def owned_story(pool: asyncpg.Pool, story_id: str, player: Player) -> asyncpg.Record:
    """stories.owner_id == 当前登录用户 且未删除；否则 404（不暴露别人的故事是否存在）。"""
    try:
        row = await pool.fetchrow("select * from stories where id = $1::uuid and owner_id = $2 and deleted_at is null",
                                  story_id, player.id)
    except (asyncpg.DataError, ValueError):
        row = None
    if row is None:
        raise not_found()
    return row


async def story_of_node(pool: asyncpg.Pool, node_id: str, player: Player) -> asyncpg.Record:
    try:
        row = await pool.fetchrow("""select s.* , n.id as node_id from nodes n join stories s on s.id = n.story_id
                                     where n.id = $1::uuid and s.owner_id = $2 and s.deleted_at is null""", node_id, player.id)
    except (asyncpg.DataError, ValueError):
        row = None
    if row is None:
        raise not_found("找不到这个节点")
    return row


async def story_of_edge(pool: asyncpg.Pool, edge_id: str, player: Player) -> asyncpg.Record:
    try:
        row = await pool.fetchrow("""select s.*, e.id as edge_id from edges e join stories s on s.id = e.story_id
                                     where e.id = $1::uuid and s.owner_id = $2 and s.deleted_at is null""", edge_id, player.id)
    except (asyncpg.DataError, ValueError):
        row = None
    if row is None:
        raise not_found("找不到这个选项")
    return row


async def story_of_character(pool: asyncpg.Pool, cid: str, player: Player) -> asyncpg.Record:
    try:
        row = await pool.fetchrow("""select s.*, c.id as character_id from characters c join stories s on s.id = c.story_id
                                     where c.id = $1::uuid and s.owner_id = $2 and s.deleted_at is null""", cid, player.id)
    except (asyncpg.DataError, ValueError):
        row = None
    if row is None:
        raise not_found("找不到这个角色")
    return row


# 创作、我的作品、数据看板：必须登录，并且只能操作自己的故事
UserDep = Depends(current_user)
# 游玩：登录用户或访客
VisitorDep = Depends(current_visitor)
OptionalUserDep = Depends(optional_user)
# 只读的游玩进度：已有身份才查，不下发访客 cookie
OptionalVisitorDep = Depends(optional_visitor)
