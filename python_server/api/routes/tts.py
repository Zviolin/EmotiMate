"""TTS 路由。"""

from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter

from core.object_storage import upload_output
from core.schemas import TTSRequest
from core.settings import get_settings
from ml.tts import AVAILABLE_VOICES, DEFAULT_VOICE, EMOTION_PRESETS, get_tts

router = APIRouter()


def _upload_tts(audio_path: str) -> None:
    path = Path(audio_path)
    try:
        rel = path.resolve().relative_to(get_settings().output_dir.resolve()).as_posix()
    except ValueError:
        return
    upload_output(rel, path)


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
    _upload_tts(result.audio_path)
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
