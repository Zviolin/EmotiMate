"""FDM 引擎：音频 → 面部表情 JSON。

优先调用独立的 FDM 微服务（FDM_SERVICE_URL，Docker 多容器栈中的 fdm 容器）；
未配置时在进程内以子进程方式调用 LAM（本地开发 / 单机部署）。
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import tempfile
import uuid
from pathlib import Path

import httpx

from core.errors import ModelUnavailable, UpstreamError
from core.settings import get_settings

logger = logging.getLogger(__name__)

LAM_SCRIPT = Path(__file__).resolve().parent / "lam_infer.py"
LAM_DIR = get_settings().models_dir / "FDM" / "LAM_Audio2Expression-main"


def lam_available() -> bool:
    """LAM 权重是否就绪（pretrained_models 目录非空）。"""
    weights = LAM_DIR / "pretrained_models"
    try:
        return LAM_DIR.exists() and weights.exists() and any(weights.iterdir())
    except OSError:
        return False


async def _run_subprocess(audio_path: str, timeout: float = 600.0) -> dict:
    proc = await asyncio.create_subprocess_exec(
        __import__("sys").executable,
        str(LAM_SCRIPT),
        audio_path,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=timeout)
    except asyncio.TimeoutError as exc:
        proc.kill()
        raise UpstreamError("LAM 推理超时") from exc

    text = stdout.decode("utf-8", errors="ignore")
    if proc.returncode != 0:
        err = stderr.decode("utf-8", errors="ignore")[-500:]
        raise UpstreamError(f"LAM 推理失败: {err}")

    marker = "INFERENCE_COMPLETE"
    if marker not in text:
        raise UpstreamError("LAM 输出缺少完成标记")
    payload = text.split(marker, 1)[1].strip()
    try:
        return json.loads(payload)
    except json.JSONDecodeError as exc:
        raise UpstreamError("LAM 输出不是合法 JSON") from exc


async def _infer_remote(service_url: str, audio_bytes: bytes, audio_filename: str) -> dict:
    """调用 FDM 微服务：POST {url}/audio2expression (multipart: audio)。"""
    url = service_url.rstrip("/") + "/audio2expression"
    files = {"audio": (audio_filename or "audio.wav", audio_bytes, "application/octet-stream")}
    try:
        async with httpx.AsyncClient(timeout=600.0) as client:
            resp = await client.post(url, files=files)
    except httpx.HTTPError as exc:
        raise UpstreamError(f"FDM 服务不可达: {exc}") from exc

    if resp.status_code != 200:
        detail: str = resp.text[:300]
        with contextlib.suppress(ValueError):
            detail = resp.json().get("error", detail)
        raise UpstreamError(f"FDM 服务错误({resp.status_code}): {detail}")

    try:
        result = resp.json()
    except ValueError as exc:
        raise UpstreamError("FDM 服务返回非 JSON") from exc
    if not result.get("success"):
        raise UpstreamError(result.get("error", "推理失败"))
    return result


class FDMEngine:
    async def is_available(self) -> bool:
        service_url = get_settings().fdm_service_url.strip()
        if service_url:
            try:
                async with httpx.AsyncClient(timeout=2.0) as client:
                    resp = await client.get(service_url.rstrip("/") + "/health")
                return resp.status_code == 200 and bool(resp.json().get("model_available"))
            except (httpx.HTTPError, ValueError):
                return False
        return lam_available()

    async def audio_to_expression(
        self,
        audio_bytes: bytes,
        audio_filename: str = "",
        output_dir: Path | None = None,
    ) -> dict:
        service_url = get_settings().fdm_service_url.strip()
        if service_url:
            result = await _infer_remote(service_url, audio_bytes, audio_filename)
        else:
            if not lam_available():
                raise ModelUnavailable(f"LAM 模型权重不存在: {LAM_DIR}/pretrained_models")
            with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as fh:
                fh.write(audio_bytes)
                tmp_path = fh.name
            try:
                result = await _run_subprocess(tmp_path)
            finally:
                Path(tmp_path).unlink(missing_ok=True)
            if not result.get("success"):
                raise UpstreamError(result.get("error", "推理失败"))

        out_dir = output_dir or (get_settings().output_dir / "expression")
        out_dir.mkdir(parents=True, exist_ok=True)
        stem = Path(audio_filename).stem if audio_filename else uuid.uuid4().hex[:12]
        out_path = out_dir / f"expr_{stem}.json"
        out_path.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")

        meta = result["animation_data"]["metadata"]
        logger.info(
            "FDM 推理完成: %d 帧, %d 维, %.2fs -> %s",
            meta["frame_count"],
            meta["dimension"],
            meta["duration"],
            out_path.name,
        )
        return {
            "expression_url": f"/output/expression/{out_path.name}",
            "expression_filename": out_path.name,
            "frame_count": meta["frame_count"],
            "dimension": meta["dimension"],
            "duration": meta["duration"],
            "fps": meta["fps"],
        }


_engine: FDMEngine | None = None


def get_fdm() -> FDMEngine:
    global _engine
    if _engine is None:
        _engine = FDMEngine()
    return _engine
