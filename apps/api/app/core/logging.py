"""日志：不打印 API Key、数据库密码、游客 ID（工程架构设计 17.6 第 48 条）。"""
import logging
import re

_SECRET = re.compile(r"(sk-or-v1-[A-Za-z0-9]+|sb_secret_[A-Za-z0-9_-]+|postgresql://[^@\s]+@)")


class Redact(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.msg, str):
            record.msg = _SECRET.sub("***", record.msg)
        return True


def setup_logging(level: int = logging.INFO) -> None:
    root = logging.getLogger()
    if any(isinstance(f, Redact) for h in root.handlers for f in h.filters):
        return
    h = logging.StreamHandler()
    h.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s", "%H:%M:%S"))
    h.addFilter(Redact())
    root.addHandler(h)
    root.setLevel(level)
    for noisy in ("httpx", "openai", "httpcore"):
        logging.getLogger(noisy).setLevel(logging.WARNING)
