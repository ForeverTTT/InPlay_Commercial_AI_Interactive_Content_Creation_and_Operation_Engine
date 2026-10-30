"""账号：注册、登录、登出、验证码、找回密码、CSRF。"""
from __future__ import annotations

import uuid

from app.services.auth import hash_password, verify_password

from .conftest import new_client, register


def test_password_hash_roundtrip():
    h = hash_password("abc12345")
    assert h.startswith("scrypt$") and verify_password("abc12345", h)
    assert not verify_password("abc12346", h)
    assert not verify_password("abc12345", None)
    assert hash_password("abc12345") != h  # 每次加盐不同


def test_register_login_logout(app):
    c, acc = register(app)
    me = c.get("/api/auth/me").json()["user"]
    assert me["username"] == acc["username"] and "***" in me["email"]  # 邮箱打码返回
    assert c.get("/api/me").status_code == 200
    c.post("/api/auth/logout")
    assert c.get("/api/me").status_code == 401
    c2 = new_client(app)
    r = c2.post("/api/auth/login", json={"login": acc["email"].upper(), "password": acc["password"]})
    assert r.status_code == 200 and c2.get("/api/me").status_code == 200
    r = new_client(app).post("/api/auth/login", json={"login": acc["username"], "password": "wrong1234"})
    assert r.status_code == 400 and r.json()["error"]["code"] == "invalid_credentials"
    r = new_client(app).post("/api/auth/login", json={"login": "nobody_" + uuid.uuid4().hex[:6], "password": "wrong1234"})
    assert r.json()["error"]["message"] == "账号或密码不正确"  # 不暴露账号是否存在


def test_register_rules(app):
    c = new_client(app)
    email = f"r_{uuid.uuid4().hex[:8]}@example.com"
    code = c.post("/api/auth/email-code", json={"email": email, "purpose": "register"}).json()["dev_code"]
    for body, field in [({"username": "ab"}, "用户名"), ({"username": "bad name!"}, "用户名"), ({"password": "12345678"}, "密码"),
                        ({"password": "abcdefgh"}, "密码")]:
        payload = {"username": f"ok_{uuid.uuid4().hex[:6]}", "email": email, "code": code, "password": "good1234", **body}
        r = c.post("/api/auth/register", json=payload)
        assert r.status_code == 422 and field in r.json()["error"]["message"], (body, r.text)
    assert c.post("/api/auth/email-code", json={"email": "not-an-email", "purpose": "register"}).status_code == 422


def test_code_attempts_and_reuse(app):
    c = new_client(app)
    email = f"a_{uuid.uuid4().hex[:8]}@example.com"
    code = c.post("/api/auth/email-code", json={"email": email, "purpose": "register"}).json()["dev_code"]
    wrong = "000000" if code != "000000" else "111111"
    body = {"username": f"a_{uuid.uuid4().hex[:6]}", "email": email, "password": "good1234"}
    for _ in range(5):
        assert c.post("/api/auth/register", json={**body, "code": wrong}).json()["error"]["code"] == "code_invalid"
    r = c.post("/api/auth/register", json={**body, "code": code})
    assert r.status_code == 400 and "太多" in r.json()["error"]["message"]  # 输错 5 次后正确的码也失效


def test_duplicate_username_and_email(app):
    _, acc = register(app)
    c = new_client(app)
    r = c.post("/api/auth/email-code", json={"email": acc["email"], "purpose": "register"})
    assert r.status_code == 409 and r.json()["error"]["code"] == "email_taken"
    email = f"d_{uuid.uuid4().hex[:8]}@example.com"
    code = c.post("/api/auth/email-code", json={"email": email, "purpose": "register"}).json()["dev_code"]
    r = c.post("/api/auth/register", json={"username": acc["username"].upper(), "email": email, "code": code, "password": "good1234"})
    assert r.status_code == 409 and r.json()["error"]["code"] == "username_taken"  # 不区分大小写


def test_reset_password_revokes_sessions(app):
    c, acc = register(app)
    anon = new_client(app)
    r = anon.post("/api/auth/email-code", json={"email": f"nobody_{uuid.uuid4().hex[:6]}@example.com", "purpose": "reset"})
    assert r.status_code == 200 and "dev_code" not in r.json()  # 邮箱没注册也返回成功，不暴露
    code = anon.post("/api/auth/email-code", json={"email": acc["email"], "purpose": "reset"}).json()["dev_code"]
    r = anon.post("/api/auth/password/reset", json={"email": acc["email"], "code": code, "password": "newpass99"})
    assert r.status_code == 200
    assert c.get("/api/me").status_code == 401  # 旧会话全部失效
    r = new_client(app).post("/api/auth/login", json={"login": acc["username"], "password": "newpass99"})
    assert r.status_code == 200


def test_cross_site_write_blocked(app):
    c, _ = register(app)
    r = c.post("/api/stories", json={"idea": "一个关于跨站请求的测试想法"}, headers={"Origin": "https://evil.example.com"})
    assert r.status_code == 403
    r = c.get("/api/me", headers={"Origin": "https://evil.example.com"})
    assert r.status_code == 200  # 只拦写请求
