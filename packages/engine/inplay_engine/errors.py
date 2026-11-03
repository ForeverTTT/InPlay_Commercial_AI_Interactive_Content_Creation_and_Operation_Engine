"""引擎里需要特殊处理的错误。"""
from __future__ import annotations

QUOTA_MESSAGE = ("模型额度用完了：请到模型服务商后台（OpenAI 的 Billing 页面，或 OpenRouter 的 Credits / Keys 页面）"
                 "充值或提高额度上限，然后再试一次")


class QuotaExceeded(Exception):
    """模型服务额度用完（OpenRouter 返回 402 / 403 Key limit exceeded；OpenAI 返回 429 insufficient_quota）。

    单个场景 / 单张图失败时引擎会跳过继续；额度用完时继续也只会全部失败，所以整个任务立刻停下，提示去充值。
    """

    def __init__(self, detail: str = ""):
        super().__init__(QUOTA_MESSAGE + (f"（{detail[:120]}）" if detail else ""))


def is_quota_error(status: int, message: str) -> bool:
    m = (message or "").lower()
    if status == 429:  # OpenAI 额度用完也是 429，要和普通限流（稍后重试就好）区分开
        return "insufficient_quota" in m or "exceeded your current quota" in m
    return status == 402 or (status == 403 and any(k in m for k in ("limit", "credit", "quota", "balance")))
