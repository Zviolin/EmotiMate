"""FDM 路由。"""

from __future__ import annotations

import base64
import binascii

from fastapi import APIRouter, File, UploadFile

from core.errors import InvalidInput
from core.object_storage import upload_output
from core.schemas import FDMRequest
from core.settings import get_settings
from ml.fdm import get_fdm

router = APIRouter()


def _upload_expression(result: dict) -> None:
    name = result.get("expression_filename")
    if name:
        upload_output(f"expression/{name}", get_settings().output_dir / "expression" / name)


@router.get("/fdm/health")
async def fdm_health() -> dict:
    return {
        "code": "ok",
        "msg": "ok",
        "data": {
            "model_available": await get_fdm().is_available(),
            "service": "FDM",
            "dimension": 58,
        },
    }


@router.post("/fdm/audio2expression")
async def audio2expression(body: FDMRequest) -> dict:
    try:
        raw = base64.b64decode(body.audio_data, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise InvalidInput("audio_data 不是合法 base64") from exc
    result = await get_fdm().audio_to_expression(raw, body.audio_filename)
    _upload_expression(result)
    return {"code": "ok", "msg": "ok", "data": result}


@router.post("/fdm/audio2expression/upload")
async def audio2expression_upload(audio: UploadFile = File(...)) -> dict:
    raw = await audio.read()
    if not raw:
        raise InvalidInput("音频为空")
    result = await get_fdm().audio_to_expression(raw, audio.filename or "")
    _upload_expression(result)
    return {"code": "ok", "msg": "ok", "data": result}
