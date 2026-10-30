"""验证码邮件。EMAIL_PROVIDER=smtp 时用 SMTP 发送；console 时只打印在后端日志里（开发用，不需要任何账号）。

SMTP 推荐：QQ 邮箱 / 163 邮箱开启 SMTP 后拿"授权码"（不是登录密码），或企业邮箱、Resend 的 SMTP。
"""
from __future__ import annotations

import asyncio
import logging
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr

from ..core.config import Settings
from ..core.errors import AppError

log = logging.getLogger("inplay.mail")

PURPOSE = {"register": "注册账号", "reset": "重设密码"}


def _body(code: str, purpose: str) -> tuple[str, str]:
    what = PURPOSE.get(purpose, "验证")
    text = (f"你的 InPlay 验证码是 {code}，用于{what}，10 分钟内有效。\n\n"
            "如果这不是你本人的操作，请忽略这封邮件。")
    html = (f"<div style='font-family:-apple-system,Helvetica,Arial,sans-serif;font-size:15px;color:#222'>"
            f"<p>你的 InPlay 验证码（{what}）：</p>"
            f"<p style='font-size:28px;letter-spacing:6px;font-weight:600'>{code}</p>"
            f"<p style='color:#888'>10 分钟内有效。如果这不是你本人的操作，请忽略这封邮件。</p></div>")
    return text, html


def _send_smtp(s: Settings, to: str, subject: str, text: str, html: str) -> None:
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = formataddr(("InPlay", s.smtp_from or s.smtp_user))
    msg["To"] = to
    msg.set_content(text)
    msg.add_alternative(html, subtype="html")
    ctx = ssl.create_default_context()
    if s.smtp_ssl:
        with smtplib.SMTP_SSL(s.smtp_host, s.smtp_port, timeout=20, context=ctx) as c:
            c.login(s.smtp_user, s.smtp_password)
            c.send_message(msg)
    else:
        with smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=20) as c:
            c.starttls(context=ctx)
            c.login(s.smtp_user, s.smtp_password)
            c.send_message(msg)


async def send_code(s: Settings, to: str, code: str, purpose: str) -> None:
    text, html = _body(code, purpose)
    subject = f"InPlay 验证码 {code}"
    if s.email_provider != "smtp":
        log.warning("【开发模式】验证码没有真正发出：%s 的%s验证码是 %s", to, PURPOSE.get(purpose, ""), code)
        return
    if not (s.smtp_host and s.smtp_user and s.smtp_password):
        raise AppError("upstream_error", "邮件服务还没有配置（SMTP_HOST / SMTP_USER / SMTP_PASSWORD）")
    try:
        await asyncio.to_thread(_send_smtp, s, to, subject, text, html)
    except (smtplib.SMTPException, OSError) as e:
        log.warning("smtp send failed: %s", type(e).__name__)
        raise AppError("upstream_error", "验证码邮件没能发出去，请检查邮箱地址或稍后再试")
