"""错误码和统一的错误格式（工程架构设计 8.1、8.2）。"""
from __future__ import annotations

import logging

import asyncpg
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

log = logging.getLogger("inplay.api")

STATUS = {
    "unauthorized": 401, "not_found": 404, "validation_error": 422, "revision_conflict": 409,
    "characters_locked": 409, "stage_not_allowed": 409, "kb_in_use": 409, "graph_rule_violation": 409, "confirm_blocked": 409,
    "generation_in_progress": 423, "job_already_running": 409, "session_mismatch": 403, "rate_limited": 429,
    "upstream_error": 502, "service_unavailable": 503,
    "invalid_credentials": 400, "code_invalid": 400, "username_taken": 409, "email_taken": 409, "forbidden": 403,
}


class AppError(Exception):
    def __init__(self, code: str, message: str, details: dict | None = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.details = details or {}
        self.status = STATUS.get(code, 400)


def not_found(what: str = "找不到这个故事") -> AppError:
    return AppError("not_found", what)


def _body(code: str, message: str, details: dict | None = None) -> dict:
    return {"error": {"code": code, "message": message, "details": details or {}}}


def install(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def _app_error(_: Request, e: AppError):
        return JSONResponse(_body(e.code, e.message, e.details), status_code=e.status)

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, e: RequestValidationError):
        errs = [{"loc": list(x.get("loc", [])), "msg": x.get("msg")} for x in e.errors()]
        return JSONResponse(_body("validation_error", "填写的内容不符合要求", {"errors": errs}), status_code=422)

    @app.exception_handler(asyncpg.RaiseError)
    async def _raise(_: Request, e: asyncpg.RaiseError):
        if "characters are locked" in str(e):
            return JSONResponse(_body("characters_locked", "角色已经确认锁定，不能再修改"), status_code=409)
        log.exception("db raise")
        return JSONResponse(_body("service_unavailable", "服务暂时出了点问题，请稍后再试"), status_code=503)

    @app.exception_handler(asyncpg.UniqueViolationError)
    async def _unique(_: Request, e: asyncpg.UniqueViolationError):
        name = getattr(e, "constraint_name", "") or ""
        if "one_bulk_job" in name or "one_job_per_target" in name:
            return JSONResponse(_body("job_already_running", "这一步正在生成中"), status_code=409)
        if "from_node" in name:
            return JSONResponse(_body("graph_rule_violation", "这两个节点之间已经有一个选项了"), status_code=409)
        if "one_start" in name:
            return JSONResponse(_body("graph_rule_violation", "故事只能有一个起点"), status_code=409)
        return JSONResponse(_body("graph_rule_violation", "数据冲突，请刷新后再试"), status_code=409)

    @app.exception_handler(asyncpg.ForeignKeyViolationError)
    async def _fk(_: Request, e):
        return JSONResponse(_body("not_found", "引用的内容不存在，可能已经被删除"), status_code=404)

    @app.exception_handler(asyncpg.CheckViolationError)
    async def _check(_: Request, e):
        return JSONResponse(_body("graph_rule_violation", "这个操作不符合故事地图的规则"), status_code=409)

    @app.exception_handler(Exception)
    async def _other(_: Request, e: Exception):
        log.exception("unhandled error")
        return JSONResponse(_body("service_unavailable", "服务暂时出了点问题，请稍后再试"), status_code=503)
