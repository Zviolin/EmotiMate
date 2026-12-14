"""对话路由：普通与流式。"""

from __future__ import annotations

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse

from api.deps import get_chat
from core.sse import SSE_HEADERS
from models.schemas import ChatRequest
from services.chat_service import ChatService

router = APIRouter()


@router.post("/chat")
async def chat(body: ChatRequest, svc: ChatService = Depends(get_chat)) -> dict:
    data = await svc.complete(body.message, body.session_id, body.config_name)
    return {"code": "ok", "msg": "ok", "data": data}


@router.post("/chat/stream")
async def chat_stream(body: ChatRequest, svc: ChatService = Depends(get_chat)) -> StreamingResponse:
    source = svc.stream(body.message, body.session_id, body.config_name)
    return StreamingResponse(source, media_type="text/event-stream", headers=SSE_HEADERS)
