"""健康检查。"""

from __future__ import annotations

import time

from fastapi import APIRouter, Request

from core.settings import get_settings

router = APIRouter()
_START = time.time()


@router.get("/health")
async def health(request: Request) -> dict:
    settings = get_settings()
    sessions = request.app.state.sessions
    return {
        "code": "ok",
        "msg": "ok",
        "data": {
            "status": "healthy",
            "service": "EmotiMate API",
            "version": "2.0.0",
            "uptime_seconds": round(time.time() - _START, 1),
            "llm_configured": bool(settings.qianfan_api_key),
            "model": settings.qianfan_model,
            "session_store": sessions.store_name,
            "session_cache": sessions.cache_name,
            "object_storage": "minio" if settings.minio_endpoint else "local",
            "fdm_service": "remote" if settings.fdm_service_url else "local",
        },
    }


@router.get("/stats")
async def stats(request: Request) -> dict:
    sessions = request.app.state.sessions
    return {
        "code": "ok",
        "msg": "ok",
        "data": {
            "session_count": len(sessions.list()),
            "uptime_seconds": round(time.time() - _START, 1),
        },
    }
