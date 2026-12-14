"""对话路由：普通与流式。"""

from __future__ import annotations

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse

from api.deps import get_chat
from core.schemas import ChatRequest
from core.sse import SSE_HEADERS
from services.chat_service import DEFAULT_EMOTION, DEFAULT_MAX_LENGTH, ChatService

router = APIRouter()


@router.post("/chat")
async def chat(body: ChatRequest, svc: ChatService = Depends(get_chat)) -> dict:
    data = await svc.complete(body.message, body.session_id, body.config_name)
    return {"code": "ok", "msg": "ok", "data": data}


@router.post("/chat/stream")
async def chat_stream(body: ChatRequest, svc: ChatService = Depends(get_chat)) -> StreamingResponse:
    source = svc.stream(
        body.message,
        body.session_id,
        body.config_name,
        emotion=body.emotion or DEFAULT_EMOTION,
        max_length=body.max_length or DEFAULT_MAX_LENGTH,
    )
    return StreamingResponse(source, media_type="text/event-stream", headers=SSE_HEADERS)
