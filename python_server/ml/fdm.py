"""FDM 引擎：子进程调用 LAM 推理，结果落盘为表情 JSON。"""

from __future__ import annotations

import asyncio
import json
import logging
import tempfile
import uuid
from pathlib import Path

from core.errors import ModelUnavailable, UpstreamError
from core.settings import get_settings

logger = logging.getLogger(__name__)

LAM_SCRIPT = Path(__file__).resolve().parent / "lam_infer.py"
LAM_DIR = get_settings().models_dir / "FDM" / "LAM_Audio2Expression-main"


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


class FDMEngine:
    async def audio_to_expression(self, audio_bytes: bytes, audio_filename: str = "") -> dict:
        if not LAM_DIR.exists():
            raise ModelUnavailable(f"LAM 模型目录不存在: {LAM_DIR}")

        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as fh:
            fh.write(audio_bytes)
            tmp_path = fh.name

        try:
            result = await _run_subprocess(tmp_path)
        finally:
            Path(tmp_path).unlink(missing_ok=True)

        if not result.get("success"):
            raise UpstreamError(result.get("error", "推理失败"))

        out_dir = get_settings().output_dir / "expression"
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
