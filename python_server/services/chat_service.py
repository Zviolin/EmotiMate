"""对话编排：会话 + LLM + SSE。

这是"上下文对话"的核心。相比旧实现的改进：
- 历史从 Session.history_for_llm() 按轮数裁剪，prompt 长度有上界
- 流式过程中累积助手回复，结束后一次性落盘（旧实现每句都读写文件）
- 客户端断开时停止生成，不浪费 token
"""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator

from core.errors import AppError, InvalidInput
from core.sessions import Session, SessionRepository
from core.sse import EventType, event
from core.sse import error as sse_error
from services.llm_service import LLMService


class ChatService:
    def __init__(self, sessions: SessionRepository, llm: LLMService, max_turns: int = 20):
        self._sessions = sessions
        self._llm = llm
        self._max_turns = max_turns

    def _prepare(self, session_id: str | None, text: str, config_name: str | None) -> Session:
        if not text.strip():
            raise InvalidInput("消息内容不能为空")
        session = self._sessions.get_or_none(session_id) or self._sessions.create(config_name or "")
        session.append("user", text)
        return session

    async def complete(
        self, text: str, session_id: str | None = None, config_name: str | None = None
    ) -> dict:
        """非流式对话。"""
        session = self._prepare(session_id, text, config_name)
        messages = session.history_for_llm(self._max_turns)
        reply = await self._llm.complete(messages, config_name)
        session.append("assistant", reply)
        self._sessions.save(session)
        return {
            "session_id": session.session_id,
            "response": reply,
            "message_count": len(session.messages),
        }

    async def stream(
        self, text: str, session_id: str | None = None, config_name: str | None = None
    ) -> AsyncIterator[str]:
        """流式对话，产出 SSE 事件字符串。

        事件序列：session_id -> text_chunk* -> done（异常时为 error -> done）
        """
        try:
            session = self._prepare(session_id, text, config_name)
        except AppError as exc:
            yield sse_error(exc.message, exc.code)
            yield event(EventType.DONE)
            return

        yield event(EventType.SESSION_ID, session_id=session.session_id)

        messages = session.history_for_llm(self._max_turns)
        parts: list[str] = []
        try:
            async for chunk in self._llm.stream(messages, config_name):
                parts.append(chunk)
                yield event(EventType.TEXT_CHUNK, content=chunk)
        except AppError as exc:
            yield sse_error(exc.message, exc.code)
        except asyncio.CancelledError:
            # 客户端断开：保存已生成内容后退出
            if parts:
                session.append("assistant", "".join(parts))
                self._sessions.save(session)
            raise
        else:
            if parts:
                session.append("assistant", "".join(parts))
                self._sessions.save(session)
        finally:
            yield event(EventType.DONE)
