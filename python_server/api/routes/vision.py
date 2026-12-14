"""视觉情感路由。"""

from __future__ import annotations

import base64
import binascii

import cv2
import numpy as np
from fastapi import APIRouter, File, UploadFile

from core.errors import InvalidInput
from ml.vision import DEEPFACE_AVAILABLE, get_vision

router = APIRouter()


def _decode_image(raw: bytes) -> np.ndarray:
    arr = np.frombuffer(raw, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise InvalidInput("无法解析图片")
    return img


def _shape(result) -> dict:
    return {
        "face_count": len(result.faces),
        "processing_time_ms": result.processing_time_ms,
        "emotions": [
            {
                "dominant_emotion": f.dominant,
                "confidence": f.confidence,
                "emotions": f.emotions,
                "region": f.region,
            }
            for f in result.faces
        ],
    }


@router.get("/vision/emotions")
async def list_emotions() -> dict:
    return {
        "code": "ok",
        "msg": "ok",
        "data": {
            "available": DEEPFACE_AVAILABLE,
            "list": ["angry", "disgust", "fear", "happy", "sad", "surprise", "neutral"],
        },
    }


@router.post("/vision/analyze")
async def analyze(image: UploadFile = File(...)) -> dict:
    raw = await image.read()
    if not raw:
        raise InvalidInput("图片为空")
    return {"code": "ok", "msg": "ok", "data": _shape(get_vision().analyze(_decode_image(raw)))}


@router.post("/vision/analyze-base64")
async def analyze_base64(body: dict) -> dict:
    data = body.get("image")
    if not data:
        raise InvalidInput("缺少 image 字段")
    try:
        raw = base64.b64decode(data, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise InvalidInput("image 不是合法 base64") from exc
    return {"code": "ok", "msg": "ok", "data": _shape(get_vision().analyze(_decode_image(raw)))}


@router.post("/vision/reset")
async def reset() -> dict:
    get_vision().reset()
    return {"code": "ok", "msg": "ok", "data": None}
