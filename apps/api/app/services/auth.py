"""注册、登录、找回密码（用户名 + 邮箱验证码 + 密码）。

安全要点：
- 密码用 scrypt（标准库）加盐哈希；比较用 hmac.compare_digest。
- 验证码 6 位数字、10 分钟有效、只存哈希、同一个码最多试 5 次；同一邮箱 60 秒内只能发一次，同一 IP 每小时最多 60 次（教室、公司共用出口 IP）。
- 登录失败统一提示"账号或密码不正确"（不暴露账号是否存在）；同一账号 / IP 15 分钟内最多失败 10 次。
- 找回密码时邮箱不存在也返回成功（不暴露邮箱是否注册过）；改密码后吊销该用户的所有会话。
- 会话 token 32 字节随机数，cookie 里放明文，库里只存 sha256。
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import re
import secrets
import uuid

import asyncpg

from ..core.config import Settings
from ..core.errors import AppError
from ..core.identity import Player, forget_user, parse_player_id, token_hash
from . import mailer

USERNAME_RE = re.compile(r"^[A-Za-z0-9_一-龥]{3,20}$")
EMAIL_RE = re.compile(r"^[^@\s]{1,64}@[^@\s]+\.[A-Za-z]{2,}$")
CODE_TTL_MIN = 10
CODE_MAX_ATTEMPTS = 5

_SCRYPT = {"n": 2**14, "r": 8, "p": 1}


# —— 密码 ——
def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.scrypt(password.encode(), salt=salt, dklen=32, **_SCRYPT)
    return f"scrypt${_SCRYPT['n']}${_SCRYPT['r']}${_SCRYPT['p']}${base64.b64encode(salt).decode()}${base64.b64encode(dk).decode()}"


def verify_password(password: str, stored: str | None) -> bool:
    if not stored or not stored.startswith("scrypt$"):
        hashlib.scrypt(password.encode(), salt=b"0" * 16, dklen=32, **_SCRYPT)  # 账号不存在也花同样的时间
        return False
    _, n, r, p, salt, dk = stored.split("$")
    got = hashlib.scrypt(password.encode(), salt=base64.b64decode(salt), dklen=32, n=int(n), r=int(r), p=int(p))
    return hmac.compare_digest(got, base64.b64decode(dk))


def check_password(password: str) -> None:
    if len(password) < 8 or len(password) > 64:
        raise AppError("validation_error", "密码需要 8–64 位")
    if not (re.search(r"[A-Za-z]", password) and re.search(r"\d", password)):
        raise AppError("validation_error", "密码需要同时包含字母和数字")


def normalize_email(email: str) -> str:
    e = (email or "").strip().lower()
    if not EMAIL_RE.match(e) or len(e) > 120:
        raise AppError("validation_error", "邮箱格式不正确")
    return e


def check_username(username: str) -> str:
    u = (username or "").strip()
    if not USERNAME_RE.match(u):
        raise AppError("validation_error", "用户名需要 3–20 个字，只能用中文、字母、数字和下划线")
    return u


def _code_hash(email: str, purpose: str, code: str) -> str:
    return hashlib.sha256(f"{email}|{purpose}|{code}".encode()).hexdigest()


async def _limit(redis, key: str, limit: int, window_s: int) -> bool:
    """计数限流：窗口内超过 limit 次返回 False。Redis 不可用时放行（不因限流组件故障挡住用户）。"""
    try:
        n = await redis.incr(key)
        if n == 1:
            await redis.expire(key, window_s)
        return n <= limit
    except Exception:  # noqa: BLE001
        return True


# —— 验证码 ——
async def send_code(pool, redis, s: Settings, email: str, purpose: str, ip: str) -> dict:
    email = normalize_email(email)
    if purpose not in ("register", "reset"):
        raise AppError("validation_error", "用途不正确")
    prefix = f"ip:{s.app_env}:rl"
    if not await _limit(redis, f"{prefix}:codeip:{ip}", 60, 3600):
        raise AppError("rate_limited", "验证码请求太多，请一小时后再试")
    exists = await pool.fetchval("select 1 from profiles where lower(email) = $1 and kind = 'user'", email)
    if purpose == "register" and exists:
        raise AppError("email_taken", "这个邮箱已经注册过了，可以直接登录")
    try:
        first = await redis.set(f"{prefix}:code:{purpose}:{email}", "1", ex=60, nx=True)
    except Exception:  # noqa: BLE001
        first = True
    if not first:
        raise AppError("rate_limited", "验证码发送太频繁，请 60 秒后再试")
    out: dict = {"sent": True}
    if purpose == "reset" and not exists:
        return out  # 不暴露邮箱是否注册过
    code = f"{secrets.randbelow(10**6):06d}"
    await pool.execute("""insert into email_codes (email, purpose, code_hash, expires_at, ip)
                          values ($1, $2, $3, now() + make_interval(mins => $4), $5)""",
                       email, purpose, _code_hash(email, purpose, code), CODE_TTL_MIN, ip)
    await mailer.send_code(s, email, code, purpose)
    if s.email_provider != "smtp" and s.app_env != "prod":
        out["dev_code"] = code  # 开发模式没有邮件服务：直接返回验证码，方便本地注册和自动测试
    return out


async def _consume_code(pool, email: str, purpose: str, code: str) -> None:
    """一条语句完成"比对 + 计数 / 作废"，独立提交（不放在注册事务里）：
    否则输错时抛出的异常会让事务回滚，错误次数永远记不上，验证码就能被暴力穷举。"""
    h = _code_hash(email, purpose, (code or "").strip())
    row = await pool.fetchrow("""
      with c as (select id from email_codes
                 where lower(email) = $1 and purpose = $2 and consumed_at is null and expires_at > now()
                 order by created_at desc limit 1)
      update email_codes e set
        attempts = e.attempts + case when e.attempts < $4 and e.code_hash = $3 then 0 else 1 end,
        consumed_at = case when e.attempts < $4 and e.code_hash = $3 then now() else null end
      from c where e.id = c.id
      returning e.consumed_at is not null as ok, e.attempts""", email, purpose, h, CODE_MAX_ATTEMPTS)
    if row is None:
        raise AppError("code_invalid", "验证码已过期，请重新获取")
    if not row["ok"]:
        if row["attempts"] > CODE_MAX_ATTEMPTS:
            raise AppError("code_invalid", "验证码输错次数太多，请重新获取")
        raise AppError("code_invalid", "验证码不正确")


# —— 会话 ——
async def create_session(pool, s: Settings, user_id: str, user_agent: str, ip: str) -> str:
    token = secrets.token_urlsafe(32)
    await pool.execute("""insert into auth_sessions (user_id, token_hash, user_agent, ip, expires_at)
                          values ($1, $2, $3, $4, now() + make_interval(days => $5))""",
                       user_id, token_hash(token), (user_agent or "")[:200], ip, s.session_days)
    return token


async def revoke_session(pool, token: str) -> None:
    await pool.execute("update auth_sessions set revoked_at = now() where token_hash = $1 and revoked_at is null",
                       token_hash(token))


def _player(row) -> Player:
    return Player(str(row["id"]), row["nickname"], row["username"], row["email"], True)


# —— 注册 / 登录 / 找回密码 ——
async def register(pool, username: str, email: str, password: str, code: str, claim_guest_ids: list[str | None]) -> Player:
    username = check_username(username)
    email = normalize_email(email)
    check_password(password)
    pw = hash_password(password)
    uid = str(uuid.uuid4())
    # 先查重再消耗验证码：用户名被占时不浪费验证码
    taken = await pool.fetchrow("""select bool_or(lower(username) = lower($1)) as u, bool_or(lower(email) = $2) as e
                                   from profiles where lower(username) = lower($1) or lower(email) = $2""", username, email)
    if taken and taken["u"]:
        raise AppError("username_taken", "这个用户名已经被用了，换一个吧")
    if taken and taken["e"]:
        raise AppError("email_taken", "这个邮箱已经注册过了，可以直接登录")
    await _consume_code(pool, email, "register", code)
    async with pool.acquire() as conn, conn.transaction():
        try:
            row = await conn.fetchrow("""
              insert into profiles (id, nickname, kind, username, email, password_hash, email_verified_at)
              values ($1, $2, 'user', $2, $3, $4, now()) returning id, nickname, username, email""",
                uid, username, email, pw)
        except asyncpg.UniqueViolationError as e:
            if "username" in str(e):
                raise AppError("username_taken", "这个用户名已经被用了，换一个吧")
            raise AppError("email_taken", "这个邮箱已经注册过了，可以直接登录")
        for gid in claim_guest_ids:
            await _claim_guest(conn, uid, gid)
    return _player(row)


async def _claim_guest(conn, uid: str, claim_guest_id: str | None) -> None:
    """把这个浏览器之前以访客身份创作的作品和游玩记录归到新账号下（只认领没有注册过的访客身份）。"""
    if not claim_guest_id:
        return
    try:
        gid = parse_player_id(claim_guest_id)
    except AppError:
        return
    ok = await conn.fetchval("select 1 from profiles where id = $1 and kind = 'guest'", gid)
    if not ok:
        return
    await conn.execute("update stories set owner_id = $2 where owner_id = $1", gid, uid)
    await conn.execute("update play_sessions set player_id = $2 where player_id = $1", gid, uid)


async def login(pool, redis, s: Settings, login_name: str, password: str, ip: str) -> Player:
    key = (login_name or "").strip().lower()
    if not key or not password:
        raise AppError("invalid_credentials", "请填写账号和密码")
    prefix = f"ip:{s.app_env}:rl"
    if not await _limit(redis, f"{prefix}:login:{key}", 10, 900) or not await _limit(redis, f"{prefix}:loginip:{ip}", 50, 900):
        raise AppError("rate_limited", "登录尝试太多，请 15 分钟后再试")
    row = await pool.fetchrow("""select id, nickname, username, email, password_hash from profiles
                                 where kind = 'user' and (lower(username) = $1 or lower(email) = $1)""", key)
    if not verify_password(password, row["password_hash"] if row else None):
        raise AppError("invalid_credentials", "账号或密码不正确")
    await pool.execute("update profiles set last_seen_at = now() where id = $1", row["id"])
    return _player(row)


async def reset_password(pool, email: str, code: str, password: str) -> None:
    email = normalize_email(email)
    check_password(password)
    pw = hash_password(password)
    await _consume_code(pool, email, "reset", code)
    async with pool.acquire() as conn, conn.transaction():
        uid = await conn.fetchval("update profiles set password_hash = $2 where lower(email) = $1 and kind = 'user' returning id",
                                  email, pw)
        if uid is None:
            raise AppError("code_invalid", "验证码不正确")
        await conn.execute("update auth_sessions set revoked_at = now() where user_id = $1 and revoked_at is null", uid)
    forget_user(str(uid))
