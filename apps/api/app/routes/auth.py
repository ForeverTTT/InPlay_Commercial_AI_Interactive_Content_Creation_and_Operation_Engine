"""账号接口：发验证码、注册、登录、登出、找回密码、当前用户。"""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, Field

from ..core.config import get_settings
from ..core.deps import OptionalUserDep
from ..core.identity import SESSION_COOKIE, VISITOR_COOKIE, Player, forget_session, token_hash
from ..services import auth as auth_svc

router = APIRouter(prefix="/api/auth")


class CodeIn(BaseModel):
    email: str = Field(max_length=120)
    purpose: Literal["register", "reset"] = "register"


class RegisterIn(BaseModel):
    username: str = Field(max_length=20)
    email: str = Field(max_length=120)
    code: str = Field(max_length=6)
    password: str = Field(max_length=64)
    # 旧版（无登录）在这个浏览器 localStorage 里的游客 ID：注册时把它名下的作品归到新账号
    claim_guest_id: str | None = Field(default=None, max_length=40)


class LoginIn(BaseModel):
    login: str = Field(max_length=120)
    password: str = Field(max_length=64)


class ResetIn(BaseModel):
    email: str = Field(max_length=120)
    code: str = Field(max_length=6)
    password: str = Field(max_length=64)


def client_ip(request: Request) -> str:
    """经过 Next.js 代理时真实 IP 在 X-Forwarded-For 第一个；只信任本机代理转发的值。"""
    peer = request.client.host if request.client else ""
    fwd = request.headers.get("x-forwarded-for", "")
    if fwd and peer in ("127.0.0.1", "::1"):
        return fwd.split(",")[0].strip()[:64]
    return peer


def user_out(p: Player) -> dict:
    return {"id": p.id, "username": p.username, "nickname": p.nickname, "email": p.email}


def _mask(email: str | None) -> str | None:
    if not email or "@" not in email:
        return email
    name, dom = email.split("@", 1)
    return f"{name[:2]}***@{dom}"


async def _start_session(request: Request, response: Response, user: Player) -> dict:
    s = get_settings()
    token = await auth_svc.create_session(request.app.state.pool, s, user.id, request.headers.get("user-agent", ""),
                                          client_ip(request))
    response.set_cookie(SESSION_COOKIE, token, max_age=s.session_days * 86400, httponly=True, samesite="lax",
                        secure=s.cookie_secure, path="/")
    return {"user": {**user_out(user), "email": _mask(user.email)}}


@router.post("/email-code")
async def email_code(body: CodeIn, request: Request):
    return await auth_svc.send_code(request.app.state.pool, request.app.state.redis, get_settings(), body.email,
                                    body.purpose, client_ip(request))


@router.post("/register")
async def register(body: RegisterIn, request: Request, response: Response):
    user = await auth_svc.register(request.app.state.pool, body.username, body.email, body.password, body.code,
                                   [request.cookies.get(VISITOR_COOKIE), body.claim_guest_id])
    response.delete_cookie(VISITOR_COOKIE, path="/")
    return await _start_session(request, response, user)


@router.post("/login")
async def login(body: LoginIn, request: Request, response: Response):
    user = await auth_svc.login(request.app.state.pool, request.app.state.redis, get_settings(), body.login,
                                body.password, client_ip(request))
    return await _start_session(request, response, user)


@router.post("/logout", status_code=204)
async def logout(request: Request):
    token = request.cookies.get(SESSION_COOKIE)
    response = Response(status_code=204)
    if token:
        await auth_svc.revoke_session(request.app.state.pool, token)
        forget_session(token_hash(token))
    response.delete_cookie(SESSION_COOKIE, path="/")
    return response


@router.post("/password/reset")
async def reset(body: ResetIn, request: Request):
    await auth_svc.reset_password(request.app.state.pool, body.email, body.code, body.password)
    return {"ok": True}


@router.get("/me")
async def me(user: Player | None = OptionalUserDep):
    """不要求登录：没登录返回 {user: null}（前端据此显示"登录 / 注册"）。"""
    return {"user": {**user_out(user), "email": _mask(user.email)} if user else None}
