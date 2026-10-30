"""父进程看门狗：`pnpm dev` 启动的 api / worker 在父进程（scripts/dev.mjs）消失后自动退出。

Windows 上关掉终端窗口或会话中断时，子进程不会收到信号，会一直占着 8000 端口和数据库连接名额
（session pooler 每个项目只有 15 个），所以每个进程自己每 3 秒检查一次父进程还在不在。
dev.mjs 通过环境变量 INPLAY_PARENT_PID 传入自己的 pid；手动启动（没有这个变量）时不检查。
"""
from __future__ import annotations

import logging
import os
import sys
import threading
import time

log = logging.getLogger("inplay.watchdog")


def _alive(pid: int) -> bool:
    if sys.platform == "win32":
        import ctypes

        synchronize, wait_timeout = 0x00100000, 0x00000102
        k32 = ctypes.windll.kernel32
        h = k32.OpenProcess(synchronize, False, pid)
        if not h:
            return False
        try:
            return k32.WaitForSingleObject(h, 0) == wait_timeout
        finally:
            k32.CloseHandle(h)
    try:
        os.kill(pid, 0)  # POSIX：信号 0 只检查是否存在
    except OSError:
        return False
    return True


def start() -> None:
    raw = os.environ.get("INPLAY_PARENT_PID")
    if not raw or not raw.isdigit():
        return
    pid = int(raw)

    def watch() -> None:
        while True:
            time.sleep(3)
            if not _alive(pid):
                log.warning("pnpm dev 已经退出，这个进程也随之退出")
                os._exit(0)

    threading.Thread(target=watch, name="parent-watchdog", daemon=True).start()
