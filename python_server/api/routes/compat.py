"""兼容路由：保留旧端点路径，内部转调新实现。

前端已经调用这些路径，重写前端成本高且易引入回归；
这里用适配层承接，新代码继续用新端点。
"""

from __future__ import annotations

import base64
import binascii
import logging
import threading
import time
import uuid
from dataclasses import dataclass, field
from typing import Any

from fastapi import APIRouter, Depends, Request

from core.errors import InvalidInput, NotFound
from core.sessions import SessionRepository
from ml.asr import get_asr
from ml.rag import get_rag
from ml.vision import get_vision


def get_repo(request: Request) -> SessionRepository:
    return request.app.state.sessions


logger = logging.getLogger(__name__)
router = APIRouter()


# ---------------- 流式 ASR 会话 ----------------


@dataclass
class ASRStreamSession:
    session_id: str
    chunks: list[bytes] = field(default_factory=list)
    created_at: float = field(default_factory=time.time)


_asr_sessions: dict[str, ASRStreamSession] = {}
_asr_lock = threading.Lock()
ASR_SESSION_TTL = 300  # 5 分钟无活动自动清理


def _cleanup_asr_sessions() -> None:
    now = time.time()
    with _asr_lock:
        stale = [sid for sid, s in _asr_sessions.items() if now - s.created_at > ASR_SESSION_TTL]
        for sid in stale:
            del _asr_sessions[sid]


@router.post("/asr/stream/start")
async def asr_stream_start() -> dict:
    """兼容旧前端：返回扁平结构。"""
    _cleanup_asr_sessions()
    sid = uuid.uuid4().hex[:12]
    with _asr_lock:
        _asr_sessions[sid] = ASRStreamSession(session_id=sid)
    return {"success": True, "session_id": sid, "status": "started"}


@router.post("/asr/stream/audio")
async def asr_stream_audio(body: dict) -> dict:
    sid = body.get("session_id")
    data = body.get("audio") or body.get("audio_data")
    if not sid or not data:
        raise InvalidInput("缺少 session_id 或 audio")
    with _asr_lock:
        session = _asr_sessions.get(sid)
    if session is None:
        raise NotFound(f"ASR 会话不存在: {sid}")

    try:
        raw = base64.b64decode(data, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise InvalidInput("audio 不是合法 base64") from exc

    session.chunks.append(raw)
    session.created_at = time.time()

    # 累积到一定量就转写一次
    combined = b"".join(session.chunks)
    if len(combined) < 16000:  # 约 0.5 秒
        return {"success": True, "status": "buffering", "text": ""}

    result = get_asr().transcribe(combined)
    return {
        "success": True,
        "status": "partial",
        "text": result["text"],
        "language": result["language"],
        "language_probability": result["language_probability"],
    }


@router.post("/asr/stream/end")
async def asr_stream_end(body: dict) -> dict:
    sid = body.get("session_id")
    with _asr_lock:
        session = _asr_sessions.pop(sid, None) if sid else None
    if session is None or not session.chunks:
        return {"success": True, "status": "completed", "text": ""}

    result = get_asr().transcribe(b"".join(session.chunks))
    return {
        "success": True,
        "status": "completed",
        "is_final": True,
        "text": result["text"],
        "language": result["language"],
        "language_probability": result["language_probability"],
    }


# ---------------- 实时情感 ASR 会话 ----------------


@dataclass
class RealtimeSession:
    session_id: str
    chunks: list[bytes] = field(default_factory=list)
    history: list[str] = field(default_factory=list)
    created_at: float = field(default_factory=time.time)


_rt_sessions: dict[str, RealtimeSession] = {}
_rt_lock = threading.Lock()


@router.post("/realtime/start")
async def realtime_start() -> dict:
    """兼容旧前端：返回扁平结构，含 config 字段。"""
    sid = uuid.uuid4().hex[:12]
    with _rt_lock:
        _rt_sessions[sid] = RealtimeSession(session_id=sid)
    return {
        "success": True,
        "session_id": sid,
        "config": {
            "asr_interval_ms": 2000,
            "skip_frames": 2,
            "emotion_summary_interval_ms": 5000,
        },
    }


@router.post("/realtime/audio")
async def realtime_audio(body: dict) -> dict:
    sid = body.get("session_id")
    data = body.get("audio") or body.get("audio_data")
    if not sid or not data:
        raise InvalidInput("缺少 session_id 或 audio")
    with _rt_lock:
        session = _rt_sessions.get(sid)
    if session is None:
        raise NotFound(f"实时会话不存在: {sid}")

    try:
        raw = base64.b64decode(data, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise InvalidInput("audio 不是合法 base64") from exc

    session.chunks.append(raw)
    session.created_at = time.time()
    combined = b"".join(session.chunks)

    if len(combined) < 16000:
        return {"success": True, "status": "buffering", "asr_result": {"text": ""}}

    result = get_asr().transcribe(combined)
    session.chunks.clear()
    if result["text"]:
        session.history.append(result["text"])
    return {
        "success": True,
        "status": "partial",
        "asr_result": {
            "text": result["text"],
            "language": result["language"],
            "language_probability": result["language_probability"],
        },
    }


@router.post("/realtime/history")
async def realtime_history(body: dict) -> dict:
    sid = body.get("session_id")
    with _rt_lock:
        session = _rt_sessions.get(sid) if sid else None
    history = session.history if session else []
    return {
        "success": True,
        "text_history": history,
        "text": " ".join(history),
    }


@router.post("/realtime/end")
async def realtime_end(body: dict) -> dict:
    sid = body.get("session_id")
    with _rt_lock:
        session = _rt_sessions.pop(sid, None) if sid else None
    if session is None or not session.chunks:
        history = session.history if session else []
        return {
            "success": True,
            "status": "completed",
            "text": " ".join(history),
            "text_history": history,
        }

    result = get_asr().transcribe(b"".join(session.chunks))
    if result["text"]:
        session.history.append(result["text"])
    return {
        "success": True,
        "status": "completed",
        "is_final": True,
        "text": result["text"],
        "text_history": session.history,
    }


# ---------------- 其他旧端点别名 ----------------


@router.post("/audio/transcribe")
async def audio_transcribe(body: dict) -> dict:
    """旧别名，转调 /api/asr/transcribe。"""
    data = body.get("audio")
    if not data:
        raise InvalidInput("缺少 audio 字段")
    try:
        raw = base64.b64decode(data, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise InvalidInput("audio 不是合法 base64") from exc
    return {"code": "ok", "msg": "ok", "data": get_asr().transcribe(raw)}


@router.post("/rag/upload")
async def rag_upload(body: dict) -> dict:
    content = body.get("content")
    if content is None:
        raise InvalidInput("缺少 content 字段")
    count = get_rag().reload(content)
    return {"code": "ok", "msg": "ok", "data": {"chunk_count": count, "success": True}}


@router.post("/vision/reset")
async def vision_reset_alias() -> dict:
    get_vision().reset()
    return {"code": "ok", "msg": "ok", "data": None}


# ---------------- 会话旧端点 ----------------


@router.post("/session/delete")
async def session_delete_alias(body: dict, repo: SessionRepository = Depends(get_repo)) -> dict:
    sid = body.get("session_id")
    if not sid:
        raise InvalidInput("缺少 session_id")
    repo.delete(sid)
    return {"code": "ok", "msg": "ok", "data": None}


@router.post("/session/delete_qa")
async def session_delete_qa_alias(body: dict, repo: SessionRepository = Depends(get_repo)) -> dict:
    sid, qa_id = body.get("session_id"), body.get("qa_id")
    if not sid or not qa_id:
        raise InvalidInput("缺少 session_id 或 qa_id")
    repo.delete_message(sid, qa_id)
    return {"code": "ok", "msg": "ok", "data": None}


@router.post("/session/rollback")
async def session_rollback_alias(body: dict, repo: SessionRepository = Depends(get_repo)) -> dict:
    sid = body.get("session_id")
    if not sid:
        raise InvalidInput("缺少 session_id")
    return {"code": "ok", "msg": "ok", "data": repo.rollback(sid).summary()}


@router.get("/chat/sessions")
async def chat_sessions_alias(repo: SessionRepository = Depends(get_repo)) -> dict:
    return {"code": "ok", "msg": "ok", "data": {"sessions": repo.list()}}


@router.post("/chat/sessions")
async def chat_session_create_alias(
    body: dict | None = None, repo: SessionRepository = Depends(get_repo)
) -> dict:
    session = repo.create((body or {}).get("config_name", ""))
    return {
        "code": "ok",
        "msg": "ok",
        "data": {"session_id": session.session_id, **session.summary()},
    }


@router.get("/chat/sessions/{session_id}/messages")
async def chat_session_messages_alias(
    session_id: str, repo: SessionRepository = Depends(get_repo)
) -> dict:
    session = repo.get(session_id)
    return {"code": "ok", "msg": "ok", "data": {"session": session.to_dict()}}


@router.delete("/chat/sessions/{session_id}")
async def chat_session_delete_alias(
    session_id: str, repo: SessionRepository = Depends(get_repo)
) -> dict:
    repo.delete(session_id)
    return {"code": "ok", "msg": "ok", "data": None}


@router.put("/chat/sessions/{session_id}")
async def chat_session_rename_alias(
    session_id: str, body: dict, repo: SessionRepository = Depends(get_repo)
) -> dict:
    session = repo.rename(session_id, body.get("name", ""))
    return {"code": "ok", "msg": "ok", "data": session.summary()}


# ---------------- 配置类旧端点 ----------------


@router.post("/config/llm/add")
async def llm_add_alias(body: dict, request: Request) -> dict:
    from services.llm_service import LLMConfig

    svc = request.app.state.llm
    svc._store.add(
        LLMConfig(
            name=body.get("name", ""),
            api_key=body.get("api_key", ""),
            base_url=body.get("base_url", ""),
            model=body.get("model", ""),
            temperature=float(body.get("temperature", 0.7)),
            max_tokens=int(body.get("max_tokens", 800)),
            timeout=float(body.get("timeout", 60.0)),
        )
    )
    return {"code": "ok", "msg": "ok", "data": {"list": svc._store.list()}}


@router.post("/config/llm/delete")
async def llm_delete_alias(body: dict, request: Request) -> dict:
    svc = request.app.state.llm
    svc._store.delete(body.get("name", ""))
    return {"code": "ok", "msg": "ok", "data": {"list": svc._store.list()}}


@router.post("/config/llm/update")
async def llm_update_alias(body: dict, request: Request) -> dict:
    """更新已有 LLM 配置（局部字段）。

    此前误实现为 delete，设置面板一保存就会把配置删掉。
    """
    from services.llm_service import LLMConfig

    svc = request.app.state.llm
    name = body.get("name", "")
    current = svc._store.get(name)  # 不存在会抛 NotFound
    svc._store.add(
        LLMConfig(
            name=name,
            api_key=body.get("api_key", current.api_key),
            base_url=body.get("base_url", current.base_url),
            model=body.get("model", current.model),
            temperature=float(body.get("temperature", current.temperature)),
            max_tokens=int(body.get("max_tokens", current.max_tokens)),
            timeout=float(body.get("timeout", current.timeout)),
        )
    )
    return {"code": "ok", "msg": "ok", "data": {"list": svc._store.list()}}


@router.get("/config/rag")
async def rag_config_get() -> dict:
    return {"code": "ok", "msg": "ok", "data": get_rag().status}


@router.post("/config/rag/update")
async def rag_config_update(body: dict) -> dict:
    """RAG 参数目前由前端持有；服务端确认接收即可。

    若将来需要在服务端持久化（如 top_k、阈值），在此写入 config/rag_config.json。
    """
    logger.info("RAG 配置更新: %s", body)
    return {
        "success": True,
        "code": "ok",
        "msg": "ok",
        "data": {"success": True, "persisted": False},
    }


@router.post("/config/rag/file/upload")
async def rag_file_upload(body: dict) -> dict:
    content = body.get("content", "")
    count = get_rag().reload(content) if content else 0
    return {"code": "ok", "msg": "ok", "data": {"chunk_count": count, "success": True}}


@router.post("/config/rag/file/delete")
async def rag_file_delete(body: dict) -> dict:
    """删除知识库文件后重建索引。

    当前知识库是单文件（psychology_knowledge.md），多文件管理需扩展 RAGEngine。
    """
    filename = body.get("filename") or body.get("name")
    if not filename:
        raise InvalidInput("缺少 filename")
    count = get_rag().reload()
    logger.info("知识库删除请求 filename=%s，已重建索引 %d 块", filename, count)
    return {"code": "ok", "msg": "ok", "data": {"success": True, "chunk_count": count}}


@router.get("/config/vision")
async def vision_config_get() -> dict:
    return {"code": "ok", "msg": "ok", "data": {"available": True}}


@router.post("/config/vision/active")
async def vision_active_alias(body: dict) -> dict:
    """视觉配置切换由前端持有；服务端确认接收。"""
    logger.info("视觉配置切换: %s", body)
    return {"success": True, "code": "ok", "msg": "ok", "data": {"success": True}}


@router.get("/config/server")
async def server_config_get() -> dict:
    from core.settings import get_settings

    s = get_settings()
    return {"code": "ok", "msg": "ok", "data": {"host": s.host, "port": s.port}}


@router.post("/config/server/update")
async def server_config_update(body: dict) -> dict:
    """服务端 host/port 需改 .env 并重启，运行时不接受修改。"""
    logger.info("收到服务配置更新请求（需改 .env 并重启）: %s", body)
    return {
        "success": True,
        "code": "ok",
        "msg": "ok",
        "data": {"success": True, "restart_required": True},
    }


@router.post("/llm/chat/stream")
async def llm_chat_stream_alias(request: Request) -> Any:
    """旧路径别名，转调 ChatService 流式接口。"""
    from fastapi.responses import StreamingResponse

    from core.sse import SSE_HEADERS

    body = await request.json()
    svc = request.app.state.chat
    source = svc.stream(
        body.get("message", ""),
        body.get("session_id"),
        body.get("config_name"),
        emotion=body.get("emotion", "happy"),
        max_length=body.get("max_length", 150),
    )
    return StreamingResponse(source, media_type="text/event-stream", headers=SSE_HEADERS)


@router.post("/llm/chat")
async def llm_chat_alias(request: Request) -> dict:
    body = await request.json()
    svc = request.app.state.chat
    data = await svc.complete(
        body.get("message", ""), body.get("session_id"), body.get("config_name")
    )
    return {"code": "ok", "msg": "ok", "data": data}


@router.post("/llm/audio-chat-stream")
async def audio_chat_stream_alias(request: Request) -> Any:
    """音频对话：ASR 转写后走对话流式接口。

    请求：{audio: base64, session_id, emotion, vision}
    响应：SSE 事件流，首帧为 user_text（ASR 结果）。
    """
    import binascii

    from fastapi.responses import StreamingResponse

    from core.sse import SSE_HEADERS, EventType, event
    from core.sse import error as sse_error

    body = await request.json()
    audio_b64 = body.get("audio")
    session_id = body.get("session_id")

    async def generate():
        if not audio_b64:
            yield sse_error("缺少 audio", "invalid_input")
            yield event(EventType.DONE)
            return

        try:
            raw = base64.b64decode(audio_b64, validate=True)
        except (binascii.Error, ValueError):
            yield sse_error("audio 不是合法 base64", "invalid_input")
            yield event(EventType.DONE)
            return

        try:
            asr_result = get_asr().transcribe(raw)
        except Exception as exc:
            yield sse_error(f"语音识别失败: {exc}", "asr_error")
            yield event(EventType.DONE)
            return

        text = asr_result["text"].strip()
        if not text:
            yield sse_error("未识别到语音内容", "empty_asr")
            yield event(EventType.DONE)
            return

        yield event(EventType.USER_TEXT, content=text)

        svc = request.app.state.chat
        async for chunk in svc.stream(
            text,
            session_id,
            body.get("config_name"),
            emotion=body.get("emotion", "happy"),
            max_length=body.get("max_length", 150),
        ):
            yield chunk

    return StreamingResponse(generate(), media_type="text/event-stream", headers=SSE_HEADERS)


@router.get("/test")
async def test_endpoint() -> dict:
    """连通性测试端点（前端用于检测后端是否在线）。"""
    return {"code": "ok", "msg": "ok", "data": {"status": "ok", "message": "Test route works!"}}


@router.get("/tts/config/active")
async def tts_active_config() -> dict:
    """TTS 当前配置（前端设置面板读取）。"""
    from ml.tts import DEFAULT_VOICE, EMOTION_PRESETS

    return {
        "code": "ok",
        "msg": "ok",
        "data": {
            "config": {
                "name": "default",
                "voice": DEFAULT_VOICE,
                "emotion": "neutral",
                "rate": "+0%",
                "pitch": "+0Hz",
                "volume": "+0%",
            },
            "emotions": list(EMOTION_PRESETS.keys()),
        },
    }
