"""身份：注册用户 + 访客（工程架构设计 8.1、17.1）。

- 注册用户：登录后下发 httpOnly cookie `inplay_session`（随机 token，库里只存 sha256），默认 30 天。
  创作、"我的作品"、数据看板都要求登录，并且只能操作 owner_id = 自己的故事。
- 访客：没登录也能玩社区故事（分享链接、企业宣传都需要免登录游玩）。第一次游玩时下发 httpOnly cookie
  `inplay_vid`（uuid v4），只用来记录游玩埋点；访客不能创作、看不到任何后台。
- 身份只来自 httpOnly cookie，前端 JS 读不到也伪造不了；不再使用 X-InPlay-User 请求头。

数据库在东京，一次查询约 270ms，所以会话查询结果在进程内存里缓存 60 秒（登出、改密码时立即失效）。
"""
from __future__ import annotations

import hashlib
import time
import uuid
from dataclasses import dataclass

from fastapi import Depends, Request, Response

from .config import get_settings
from .errors import AppError

SESSION_COOKIE = "inplay_session"
VISITOR_COOKIE = "inplay_vid"
_SESSION_TTL = 60
_GUEST_TTL = 600

_sessions: dict[str, tuple[float, Player | None]] = {}
_guests: dict[str, float] = {}


@dataclass
class Player:
    id: str
    nickname: str
    username: str | None = None
    email: str | None = None
    is_user: bool = False


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def parse_player_id(raw: str | None) -> str:
    try:
        u = uuid.UUID(str(raw))
    except (ValueError, TypeError):
        raise AppError("unauthorized", "身份信息不正确，请刷新页面")
    if u.version != 4:
        raise AppError("unauthorized", "身份信息不正确，请刷新页面")
    return str(u)


def forget_session(th: str) -> None:
    _sessions.pop(th, None)


def forget_user(user_id: str) -> None:
    for k in [k for k, (_, p) in _sessions.items() if p and p.id == user_id]:
        _sessions.pop(k, None)


def remember_nickname(user_id: str, nickname: str) -> None:
    for k, (t, p) in list(_sessions.items()):
        if p and p.id == user_id:
            _sessions[k] = (t, Player(p.id, nickname, p.username, p.email, True))


async def session_user(request: Request) -> Player | None:
    token = request.cookies.get(SESSION_COOKIE)
    if not token or len(token) > 200:
        return None
    th = token_hash(token)
    hit = _sessions.get(th)
    if hit and time.monotonic() - hit[0] < _SESSION_TTL:
        return hit[1]
    row = await request.app.state.pool.fetchrow("""
      select p.id, p.nickname, p.username, p.email from auth_sessions s join profiles p on p.id = s.user_id
      where s.token_hash = $1 and s.revoked_at is null and s.expires_at > now() and p.kind in ('user', 'system')""", th)
    player = Player(str(row["id"]), row["nickname"], row["username"], row["email"], True) if row else None
    _sessions[th] = (time.monotonic(), player)
    return player


async def current_user(request: Request) -> Player:
    """必须登录：创作、我的作品、数据看板。"""
    user = await session_user(request)
    if user is None:
        raise AppError("unauthorized", "请先登录")
    return user


async def optional_user(request: Request) -> Player | None:
    return await session_user(request)


async def _ensure_guest(pool, vid: str) -> None:
    hit = _guests.get(vid)
    if hit and time.monotonic() - hit < _GUEST_TTL:
        return
    await pool.execute("""
      insert into profiles (id, nickname, kind) values ($1, '访客', 'guest')
      on conflict (id) do update set last_seen_at = now()""", vid)
    _guests[vid] = time.monotonic()


async def current_visitor(request: Request, response: Response) -> Player:
    """游玩：登录用户用自己的账号；没登录用访客 cookie（没有就下发一个）。"""
    user = await session_user(request)
    if user is not None:
        return user
    raw = request.cookies.get(VISITOR_COOKIE)
    try:
        vid = parse_player_id(raw)
    except AppError:
        vid = str(uuid.uuid4())
        response.set_cookie(VISITOR_COOKIE, vid, max_age=365 * 86400, httponly=True, samesite="lax",
                            secure=get_settings().cookie_secure, path="/")
    await _ensure_guest(request.app.state.pool, vid)
    return Player(vid, "访客")


async def optional_visitor(request: Request) -> Player | None:
    """只读查询（已解锁结局）：登录用户或已有访客 cookie 的访客；没有身份就返回 None，不下发新 cookie。"""
    user = await session_user(request)
    if user is not None:
        return user
    try:
        return Player(parse_player_id(request.cookies.get(VISITOR_COOKIE)), "访客")
    except AppError:
        return None


CurrentUser = Depends(current_user)
CurrentVisitor = Depends(current_visitor)
OptionalUser = Depends(optional_user)
