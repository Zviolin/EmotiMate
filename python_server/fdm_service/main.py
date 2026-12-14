"""FDM 模型微服务：LAM Audio2Expression（音频 → 58 维面部表情序列）。

和 backend 用同一个镜像（emotimate-backend），只是启动命令不同：
    python -m uvicorn fdm_service.main:app --host 0.0.0.0 --port 8000

接口：
    GET  /health            -> {"status": "ok", "model_available": bool, ...}
    POST /audio2expression  -> multipart: audio=<音频文件>，返回 LAM 推理 JSON
"""

from __future__ import annotations

import asyncio
import json
import logging
import sys
import tempfile
from pathlib import Path

from fastapi import FastAPI, File, UploadFile
from fastapi.responses import JSONResponse

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("fdm_service")

APP_DIR = Path(__file__).resolve().parent.parent
LAM_SCRIPT = APP_DIR / "ml" / "lam_infer.py"
LAM_DIR = APP_DIR / "models" / "FDM" / "LAM_Audio2Expression-main"
WEIGHTS_DIR = LAM_DIR / "pretrained_models"

app = FastAPI(title="EmotiMate FDM Service", version="2.0.0")


def _model_available() -> bool:
    try:
        return LAM_SCRIPT.exists() and WEIGHTS_DIR.exists() and any(WEIGHTS_DIR.iterdir())
    except OSError:
        return False


@app.get("/health")
async def health() -> dict:
    return {
        "status": "ok",
        "service": "emotimate-fdm",
        "model_available": _model_available(),
        "model_dir": str(LAM_DIR),
    }


@app.post("/audio2expression")
async def audio2expression(audio: UploadFile = File(...)):
    if not _model_available():
        return JSONResponse(
            {"success": False, "error": f"LAM 模型权重不存在: {WEIGHTS_DIR}"},
            status_code=503,
        )

    data = await audio.read()
    if not data:
        return JSONResponse({"success": False, "error": "音频为空"}, status_code=422)

    suffix = Path(audio.filename or "audio.wav").suffix or ".wav"
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as fh:
        fh.write(data)
        tmp_path = fh.name

    proc = None
    try:
        proc = await asyncio.create_subprocess_exec(
            sys.executable,
            str(LAM_SCRIPT),
            tmp_path,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        try:
            stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=600.0)
        except asyncio.TimeoutError:
            proc.kill()
            return JSONResponse({"success": False, "error": "LAM 推理超时"}, status_code=504)
    finally:
        Path(tmp_path).unlink(missing_ok=True)

    text = stdout.decode("utf-8", errors="ignore")
    if proc.returncode != 0:
        err = stderr.decode("utf-8", errors="ignore")[-500:]
        logger.warning("LAM 推理失败: %s", err)
        return JSONResponse({"success": False, "error": err}, status_code=502)

    marker = "INFERENCE_COMPLETE"
    if marker not in text:
        return JSONResponse({"success": False, "error": "LAM 输出缺少完成标记"}, status_code=502)

    payload = text.split(marker, 1)[1].strip()
    try:
        result = json.loads(payload)
    except json.JSONDecodeError:
        return JSONResponse({"success": False, "error": "LAM 输出不是合法 JSON"}, status_code=502)
    return result
