"""FastAPI 应用入口。

替代旧的 app.py（1073 行 if/elif 路由）。
路由按业务域拆分到 api/routes/，自动生成 /docs。
"""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from api.routes import asr, chat, compat, config, fdm, health, rag, sessions, tts, vision, vrm
from core.errors import AppError, app_error_handler, unhandled_error_handler
from core.sessions import SessionRepository
from core.settings import get_settings
from services.chat_service import ChatService
from services.llm_service import LLMConfigStore, LLMService

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    if not settings.qianfan_api_key:
        logger.warning("未设置 QIANFAN_API_KEY，对话功能不可用")

    sessions_repo = SessionRepository(cache_size=settings.session_cache_size)
    llm_service = LLMService(LLMConfigStore())

    app.state.settings = settings
    app.state.sessions = sessions_repo
    app.state.llm = llm_service
    app.state.chat = ChatService(sessions_repo, llm_service, settings.max_history_turns)

    logger.info("服务启动: http://%s:%s", settings.host, settings.port)
    yield
    await llm_service.aclose()
    logger.info("服务已关闭")


def create_app() -> FastAPI:
    app = FastAPI(
        title="EmotiMate API",
        version="2.0.0",
        description="情感陪护虚拟数字人系统",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.add_exception_handler(AppError, app_error_handler)
    app.add_exception_handler(Exception, unhandled_error_handler)

    app.include_router(health.router, prefix="/api", tags=["health"])
    app.include_router(chat.router, prefix="/api", tags=["chat"])
    app.include_router(sessions.router, prefix="/api", tags=["sessions"])
    app.include_router(config.router, prefix="/api", tags=["config"])
    app.include_router(asr.router, prefix="/api", tags=["asr"])
    app.include_router(tts.router, prefix="/api", tags=["tts"])
    app.include_router(vision.router, prefix="/api", tags=["vision"])
    app.include_router(fdm.router, prefix="/api", tags=["fdm"])
    app.include_router(rag.router, prefix="/api", tags=["rag"])
    app.include_router(compat.router, prefix="/api", tags=["compat"])
    app.include_router(vrm.router, prefix="/api", tags=["vrm"])
    # 静态资源：前端用 /vrm/xxx 和 /assets/xxx（不带 /api 前缀）
    app.include_router(vrm.static_router, tags=["static"])

    return app


app = create_app()
