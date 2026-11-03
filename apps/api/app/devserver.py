"""开发模式启动 api（scripts/dev.mjs）：就是 uvicorn 命令行，只改了 Windows 上的重载方式。

uvicorn 在 Windows 上重载时用 os.kill(旧进程, CTRL_C_EVENT) 让旧进程退出；但 Ctrl+C 只能发给整个控制台或
进程组组长，旧进程是 multiprocessing 起的普通子进程，谁也收不到：日志停在 "Reloading..."，旧进程继续用旧代码
响应，重载进程卡在 join() 上，只能重启 pnpm dev。
这里改成：重载时 set 一个跨进程 Event，旧进程里的线程收到后在主线程模拟一次 Ctrl+C，uvicorn 照常优雅关闭
（开着的进度流 SSE 最多等 --timeout-graceful-shutdown 秒，再执行 lifespan）；JOIN_TIMEOUT 秒还没退出就强制结束。
用法同 uvicorn：uv run python -m app.devserver app.main:create_app --factory --reload ...
"""
from __future__ import annotations

import _thread
import signal
import sys
import threading

from uvicorn import _subprocess
from uvicorn.main import main
from uvicorn.supervisors import basereload

JOIN_TIMEOUT = 15


class _Target:
    """子进程入口：先起一个线程等重载通知，再照常运行 uvicorn。"""

    def __init__(self, target, stop):
        self.target, self.stop = target, stop

    def __call__(self, sockets=None):
        threading.Thread(target=self._wait, name="reload-stop", daemon=True).start()
        self.target(sockets=sockets)

    def _wait(self):
        self.stop.wait()
        _thread.interrupt_main(signal.SIGINT)  # 交给 uvicorn 自己的 Ctrl+C 处理（优雅关闭）


def _get_subprocess(config, target, sockets):
    stop = _subprocess.spawn.Event()
    process = _subprocess.get_subprocess(config=config, target=_Target(target, stop), sockets=sockets)
    process.stop = stop
    return process


def _restart(self):
    self.process.stop.set()
    self.process.join(JOIN_TIMEOUT)
    if self.process.is_alive():
        basereload.logger.warning("旧进程 %d 秒内没有退出，强制结束", JOIN_TIMEOUT)
        self.process.terminate()
        self.process.join()
    self.process = _get_subprocess(self.config, self.target, self.sockets)
    self.process.start()


if sys.platform == "win32":
    basereload.get_subprocess = _get_subprocess
    basereload.BaseReload.restart = _restart

if __name__ == "__main__":
    main()
