"""对话编排：会话 + LLM + 逐句 TTS/FDM + SSE。

相比旧实现的改进：
- 历史从 Session.history_for_llm() 按轮数裁剪，prompt 长度有上界
- 流式过程中累积助手回复，结束后一次性落盘（旧实现每句都读写文件）
- 客户端断开时停止生成，不浪费 token
- 句子级 TTS/FDM 以 asyncio 并发（每批 2 句），替代旧线程池 + 同步 HTTP 回环
"""

from __future__ import annotations

import asyncio
import uuid
from collections.abc import AsyncIterator
from datetime import datetime

from core.errors import AppError, InvalidInput
from core.sessions import Session, SessionRepository
from core.settings import get_settings
from core.sse import EventType, event
from core.sse import error as sse_error
from services.llm_service import LLMService
from services.sentence_pipeline import (
    clean_text_format,
    process_sentence,
    split_sentences,
    strip_think,
    truncate_text,
)

DEFAULT_EMOTION = "happy"
DEFAULT_MAX_LENGTH = 150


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
        if not session.name:
            stripped = text.strip()
            session.name = stripped if len(stripped) <= 8 else stripped[:8] + "..."
        return session

    async def complete(
        self, text: str, session_id: str | None = None, config_name: str | None = None
    ) -> dict:
        """非流式对话（不带语音/表情）。"""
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
        self,
        text: str,
        session_id: str | None = None,
        config_name: str | None = None,
        emotion: str = DEFAULT_EMOTION,
        max_length: int | None = DEFAULT_MAX_LENGTH,
    ) -> AsyncIterator[str]:
        """流式对话，产出 SSE 事件字符串。

        事件序列：session_id -> sentence* -> done（异常时为 error -> done）
        每个 sentence 事件携带该句的 audio_url / expression_url / qa_folder 等，
        前端据此逐句播放音频并驱动 3D 表情。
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
        except AppError as exc:
            yield sse_error(exc.message, exc.code)
            yield event(EventType.DONE)
            return
        except asyncio.CancelledError:
            if parts:
                session.append("assistant", "".join(parts))
                self._sessions.save(session)
            raise

        full_text = clean_text_format(strip_think("".join(parts)))
        full_text = truncate_text(full_text, max_length)
        if not full_text:
            yield sse_error("模型未返回内容", "empty_response")
            yield event(EventType.DONE)
            return

        sentences = split_sentences(full_text) or [full_text]
        total = len(sentences)
        qa_id = f"qa_{datetime.now():%Y%m%d_%H%M%S}_{uuid.uuid4().hex[:8]}"
        qa_folder = f"{session.session_id}/{qa_id}"
        topic_dir = get_settings().output_dir / session.session_id / qa_id
        audio_dir = topic_dir / "audio"
        expression_dir = topic_dir / "expression"
        audio_dir.mkdir(parents=True, exist_ok=True)
        expression_dir.mkdir(parents=True, exist_ok=True)

        results = 0
        for start in range(0, total, 2):  # 每批 2 句并发（与旧实现一致）
            batch = sentences[start : start + 2]
            batch_results = await asyncio.gather(
                *(
                    process_sentence(
                        sent,
                        start + i,
                        session_id=session.session_id,
                        qa_id=qa_id,
                        emotion=emotion,
                        audio_dir=audio_dir,
                        expression_dir=expression_dir,
                    )
                    for i, sent in enumerate(batch)
                )
            )
            batch_results.sort(key=lambda r: r["index"])
            for result in batch_results:
                result["sentence_index"] = results
                result["qa_folder"] = qa_folder
                result["total_sentences"] = total
                results += 1
                yield event(EventType.SENTENCE, **result)

        msg = session.append("assistant", full_text)
        msg.qa_folder = qa_folder
        msg.total_sentences = total
        self._sessions.save(session)

        yield event(EventType.DONE)
