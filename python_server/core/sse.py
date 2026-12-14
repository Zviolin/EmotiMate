"""SSE 事件构造与响应。

事件契约见 Docs/Standards/项目规范文档/18-流式接口规范.md。
所有流式端点必须用这里的构造器，保证终止事件与类型枚举全项目一致。
"""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from enum import Enum

from fastapi.responses import StreamingResponse


class EventType(str, Enum):
    SESSION_ID = "session_id"
    STATUS = "status"
    TEXT_CHUNK = "text_chunk"
    SENTENCE = "sentence"
    VISION_EMOTION = "vision_emotion"
    USER_TEXT = "user_text"
    ERROR = "error"
    DONE = "done"


# 规范 18 §2.1：缺 charset 会导致中文乱码，缺 X-Accel-Buffering 会被 Nginx 缓冲
SSE_HEADERS = {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no",
}


def event(kind: EventType, **payload) -> str:
    """构造一条 SSE 事件字符串。"""
    body = {"type": kind.value, **payload}
    return f"data: {json.dumps(body, ensure_ascii=False)}\n\n"


def done() -> str:
    return event(EventType.DONE)


def error(message: str, code: str = "stream_error") -> str:
    return event(EventType.ERROR, message=message, code=code)


def sse_response(source: AsyncIterator[str]) -> StreamingResponse:
    """把异步字符串迭代器包成 SSE 响应。"""
    return StreamingResponse(
        source,
        media_type="text/event-stream",
        headers=SSE_HEADERS,
    )
