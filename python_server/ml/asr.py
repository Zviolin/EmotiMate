"""ASR 模型：Faster-Whisper 封装，懒加载 + 线程安全单例。"""

from __future__ import annotations

import logging
import tempfile
import threading
from pathlib import Path
from typing import Any

from core.errors import ModelUnavailable
from core.settings import get_settings

logger = logging.getLogger(__name__)

_MODEL_LOCK = threading.Lock()


class ASREngine:
    """语音识别引擎。模型只加载一次，后续复用。"""

    _instance: ASREngine | None = None

    def __new__(cls) -> ASREngine:
        if cls._instance is None:
            with _MODEL_LOCK:
                if cls._instance is None:
                    obj = super().__new__(cls)
                    obj._model = None
                    obj._load_failed = False
                    cls._instance = obj
        return cls._instance

    @property
    def is_loaded(self) -> bool:
        return self._model is not None

    def _load(self) -> None:
        if self._model is not None or self._load_failed:
            return
        with _MODEL_LOCK:
            if self._model is not None or self._load_failed:
                return
            try:
                from faster_whisper import WhisperModel
            except ImportError:
                logger.error("faster-whisper 未安装")
                self._load_failed = True
                return

            model_path = get_settings().models_dir / "ASR" / "models" / "large-v3"
            if not model_path.exists():
                logger.error("ASR 模型路径不存在: %s", model_path)
                self._load_failed = True
                return

            device, compute_type = "cpu", "int8"
            try:
                import torch

                if torch.cuda.is_available():
                    device, compute_type = "cuda", "float16"
                    logger.info("ASR 使用 GPU: %s", torch.cuda.get_device_name(0))
            except ImportError:
                pass

            logger.info("加载 ASR 模型 device=%s compute=%s", device, compute_type)
            self._model = WhisperModel(
                model_size_or_path=str(model_path),
                device=device,
                compute_type=compute_type,
                num_workers=1,
                cpu_threads=4,
            )
            logger.info("ASR 模型加载完成")

    def transcribe(
        self,
        audio_bytes: bytes,
        language: str | None = "zh",
        beam_size: int = 1,
        vad_filter: bool = False,
    ) -> dict[str, Any]:
        """转写音频字节，返回文本与元信息。"""
        self._load()
        if self._model is None:
            raise ModelUnavailable("ASR 模型不可用")

        suffix = ".wav"
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as fh:
            fh.write(audio_bytes)
            tmp_path = fh.name

        try:
            segments, info = self._model.transcribe(
                tmp_path,
                language=language,
                beam_size=beam_size,
                vad_filter=vad_filter,
                condition_on_previous_text=False,
                compression_ratio_threshold=2.5,
            )
            text = "".join(seg.text for seg in segments).strip()
            return {
                "text": text,
                "language": info.language if info else None,
                "language_probability": info.language_probability if info else None,
            }
        finally:
            Path(tmp_path).unlink(missing_ok=True)


def get_asr() -> ASREngine:
    return ASREngine()
