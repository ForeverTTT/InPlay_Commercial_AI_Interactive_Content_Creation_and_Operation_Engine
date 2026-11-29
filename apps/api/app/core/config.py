"""配置：全部从项目根目录的 .env 读取（工程架构设计 14.1）。"""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from dotenv import dotenv_values
from inplay_engine.llm import LLMSettings
from inplay_engine.orchestrator.flags import FeatureFlags
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[4]
ENV_FILE = ROOT / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=str(ENV_FILE), env_file_encoding="utf-8", extra="ignore")

    app_env: str = "dev"
    public_origin: str = "http://localhost:3000"
    database_url: str = ""
    database_url_direct: str = ""
    redis_url: str = "redis://localhost:6379/0"
    feature_flags: str = "{}"
    db_pool_size: int = 5
    # API 连哪个 pooler：session（5432，默认，更快）/ transaction（6543，没有 15 个客户端的上限）。
    # session pooler 被残留连接占满（EMAXCONNSESSION）时，在 .env 设 API_DB_MODE=transaction 临时绕开
    api_db_mode: str = "session"

    # 登录（cookie 会话）和验证码邮件
    cookie_secure: bool = False          # 公网 HTTPS 部署时设为 true
    session_days: int = 30
    email_provider: str = "console"      # smtp / console（console：验证码打印在后端日志里，开发模式下接口也会返回）
    smtp_host: str = ""
    smtp_port: int = 465
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    smtp_ssl: bool = True                # 465 用 SSL；587 用 STARTTLS 时设为 false

    @property
    def db_dsn(self) -> str:
        # 实测：session pooler（5432）+ 语句缓存每个查询约 270ms，transaction pooler（6543）约 720ms，
        # 所以 API 用 session pooler（见工程架构设计 17.6）。
        if self.api_db_mode == "transaction" and self.database_url:
            return self.database_url
        return self.database_url_direct or self.database_url

    @property
    def worker_dsn(self) -> str:
        # worker 用 transaction pooler：session pooler 每个项目最多 15 个客户端，被强制结束的进程留下的连接
        # 要过一段时间才释放，worker 一多就会 EMAXCONNSESSION；后台任务对每条查询慢一点不敏感
        return self.database_url or self.database_url_direct

    @property
    def flags(self) -> FeatureFlags:
        return FeatureFlags.from_json(self.feature_flags)

    def _llm_env(self) -> dict:
        raw = {k: v for k, v in dotenv_values(ENV_FILE).items() if v is not None} if ENV_FILE.exists() else {}
        import os
        raw.update({k: v for k, v in os.environ.items() if k.startswith(("LLM_", "OPENAI_", "OPENROUTER_", "QWEN_", "IMAGE_", "MODERATION_", "USD_"))})
        return raw

    def llm_for(self, provider: str | None) -> LLMSettings:
        """这一步单独换接口：文字和配图都走这一家。不传就用 .env 里的默认。"""
        raw = self._llm_env()
        if provider in ("openai", "openrouter", "qwen"):
            raw = {**raw, "LLM_BACKEND": provider, "IMAGE_PROVIDER": provider}
        return LLMSettings.from_env(raw)

    @property
    def llm(self) -> LLMSettings:
        return self.llm_for(None)

    @property
    def redis_prefix(self) -> str:
        return f"ip:{self.app_env}"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
