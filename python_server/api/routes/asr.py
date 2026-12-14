"""ASR 路由。"""

from __future__ import annotations

import base64
import binascii

from fastapi import APIRouter, File, UploadFile

from core.errors import InvalidInput
from ml.asr import get_asr

router = APIRouter()


def _decode_base64(data: str) -> bytes:
    try:
        return base64.b64decode(data, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise InvalidInput("audio 不是合法的 base64") from exc


@router.get("/asr/health")
async def asr_health() -> dict:
    engine = get_asr()
    return {
        "code": "ok",
        "msg": "ok",
        "data": {"model_loaded": engine.is_loaded, "service": "ASR"},
    }


@router.post("/asr/transcribe")
async def transcribe(audio: UploadFile = File(...)) -> dict:
    raw = await audio.read()
    if not raw:
        raise InvalidInput("音频为空")
    result = get_asr().transcribe(raw)
    return {"code": "ok", "msg": "ok", "data": result}


@router.post("/asr/transcribe-base64")
async def transcribe_base64(body: dict) -> dict:
    data = body.get("audio")
    if not data:
        raise InvalidInput("缺少 audio 字段")
    result = get_asr().transcribe(_decode_base64(data))
    return {"code": "ok", "msg": "ok", "data": result}
