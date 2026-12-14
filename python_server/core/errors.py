"""统一错误类型与异常处理器。

所有业务异常继承 AppError，携带 HTTP 状态码与机器可读 code。
响应体统一为 {code, msg, data}（规范 08 §3）。
"""

from __future__ import annotations

from fastapi import Request
from fastapi.responses import JSONResponse


class AppError(Exception):
    """所有业务异常的基类。"""

    status: int = 500
    code: str = "internal_error"

    def __init__(self, message: str = "服务内部错误"):
        super().__init__(message)
        self.message = message


class InvalidInput(AppError):
    status = 422
    code = "invalid_input"


class NotFound(AppError):
    status = 404
    code = "not_found"


class Unauthorized(AppError):
    status = 401
    code = "unauthorized"


class Conflict(AppError):
    status = 409
    code = "conflict"


class RateLimited(AppError):
    status = 429
    code = "rate_limited"


class UpstreamError(AppError):
    status = 502
    code = "upstream_error"


class UpstreamTimeout(AppError):
    status = 504
    code = "upstream_timeout"


class ModelUnavailable(AppError):
    status = 503
    code = "model_unavailable"


def _envelope(code: str, message: str, status: int) -> JSONResponse:
    return JSONResponse(
        {"code": code, "msg": message, "data": None},
        status_code=status,
    )


async def app_error_handler(_: Request, exc: AppError) -> JSONResponse:
    return _envelope(exc.code, exc.message, exc.status)


async def unhandled_error_handler(_: Request, exc: Exception) -> JSONResponse:
    return _envelope("internal_error", f"服务器错误: {exc}", 500)
