"""TTS 路由。"""

from __future__ import annotations

from fastapi import APIRouter

from ml.tts import AVAILABLE_VOICES, DEFAULT_VOICE, EMOTION_PRESETS, get_tts
from models.schemas import TTSRequest

router = APIRouter()


@router.get("/tts/emotions")
async def list_emotions() -> dict:
    return {"code": "ok", "msg": "ok", "data": {"list": EMOTION_PRESETS}}


@router.get("/tts/voices")
async def list_voices() -> dict:
    return {
        "code": "ok",
        "msg": "ok",
        "data": {"list": AVAILABLE_VOICES, "default": DEFAULT_VOICE},
    }


@router.post("/tts/synthesize")
async def synthesize(body: TTSRequest) -> dict:
    result = await get_tts().synthesize(
        body.text, emotion=body.emotion, voice=body.voice or DEFAULT_VOICE
    )
    return {
        "code": "ok",
        "msg": "ok",
        "data": {
            "audio_path": result.audio_path,
            "text": result.text,
            "emotion": result.emotion,
            "voice": result.voice,
            "duration": result.duration,
        },
    }
