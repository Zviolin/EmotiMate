"""依赖注入。"""

from __future__ import annotations

from fastapi import Request

from core.sessions import SessionRepository
from services.chat_service import ChatService
from services.llm_service import LLMService


def get_sessions(request: Request) -> SessionRepository:
    return request.app.state.sessions


def get_llm(request: Request) -> LLMService:
    return request.app.state.llm


def get_chat(request: Request) -> ChatService:
    return request.app.state.chat
