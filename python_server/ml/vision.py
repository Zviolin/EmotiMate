"""视觉情感引擎：DeepFace 封装 + 校准与平滑。

校准逻辑保留原实现（防假悲伤、防皱眉变害怕等专家规则），
这些是业务知识，不能简化。
"""

from __future__ import annotations

import logging
import time
from collections import deque
from dataclasses import dataclass, field
from typing import Any

import cv2
import numpy as np

logger = logging.getLogger(__name__)

try:
    from deepface import DeepFace

    DEEPFACE_AVAILABLE = True
except Exception as exc:
    # deepface 的依赖链很脆（tensorflow / retinaface / tf-keras 版本互斥），
    # 任何初始化失败都应降级而非让整个服务起不来。
    logger.warning("DeepFace 不可用，视觉情感功能降级: %s", exc)
    DeepFace = None  # type: ignore[assignment]
    DEEPFACE_AVAILABLE = False


@dataclass
class FaceEmotion:
    dominant: str
    confidence: float
    emotions: dict[str, float]
    region: dict[str, Any] = field(default_factory=dict)


@dataclass
class VisionResult:
    faces: list[FaceEmotion]
    processing_time_ms: float


class VisionEngine:
    def __init__(self, buffer_size: int = 10):
        self._buffer: deque = deque(maxlen=buffer_size)
        self._clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
        self._last_stable: str | None = None
        self._candidate: str | None = None
        self._persistence = 0

    # ---------- 校准 ----------

    @staticmethod
    def calibrate(raw: dict[str, float]) -> dict[str, float]:
        """专家决策校准，防常见误判。"""
        adj = dict(raw)
        # 中立优先：防假悲伤
        if adj.get("neutral", 0) > 15 and adj.get("sad", 0) < adj["neutral"] * 3:
            adj["sad"] = adj.get("sad", 0) * 0.3
            adj["neutral"] = adj["neutral"] * 1.2
        # 愤怒保护：防咬牙变开心
        if adj.get("happy", 0) > 40 and adj.get("angry", 0) > 10:
            adj["happy"] *= 0.4
            adj["angry"] *= 1.5
        # 皱眉校准：防皱眉变害怕
        if adj.get("fear", 0) > 30 and adj.get("angry", 0) > 5:
            adj["fear"] *= 0.2
            adj["angry"] *= 1.8
        # 惊讶保护：防张嘴变悲伤
        if adj.get("surprise", 0) > 10 and adj.get("sad", 0) > adj.get("surprise", 0):
            adj["sad"] *= 0.2
            adj["surprise"] *= 1.3
        # 厌恶平衡
        adj["disgust"] = adj.get("disgust", 0) * (0.1 if adj.get("disgust", 0) < 25 else 1.1)
        return adj

    def _smooth(self, emotions: dict[str, float]) -> dict[str, float]:
        self._buffer.append(emotions)
        keys = set(emotions)
        for item in self._buffer:
            keys |= set(item)
        return {k: sum(item.get(k, 0) for item in self._buffer) / len(self._buffer) for k in keys}

    def _stabilize(self, emotion: str, confidence: float, threshold: int = 2) -> tuple[str, float]:
        """防跳变：新情感需连续出现 threshold 次才切换。"""
        if emotion == self._last_stable:
            self._candidate, self._persistence = None, 0
            return emotion, confidence
        if emotion == self._candidate:
            self._persistence += 1
        else:
            self._candidate, self._persistence = emotion, 1
        if self._persistence >= threshold or self._last_stable is None:
            self._last_stable = emotion
            self._candidate, self._persistence = None, 0
        return self._last_stable or emotion, confidence

    def reset(self) -> None:
        self._buffer.clear()
        self._last_stable = None
        self._candidate = None
        self._persistence = 0

    # ---------- 分析 ----------

    def analyze(self, image: np.ndarray, enforce_detection: bool = False) -> VisionResult:
        if not DEEPFACE_AVAILABLE:
            from core.errors import ModelUnavailable

            raise ModelUnavailable("DeepFace 未安装，视觉情感不可用")

        start = time.perf_counter()
        h, w = image.shape[:2]
        if w > 640:
            image = cv2.resize(image, (640, int(h * 640 / w)))

        if getattr(self, "_enhance", True):
            yuv = cv2.cvtColor(image, cv2.COLOR_BGR2YUV)
            yuv[:, :, 0] = self._clahe.apply(yuv[:, :, 0])
            image = cv2.cvtColor(yuv, cv2.COLOR_YUV2BGR)

        results = DeepFace.analyze(
            image,
            actions=["emotion"],
            enforce_detection=enforce_detection,
            detector_backend="opencv",
            silent=True,
        )
        if not isinstance(results, list):
            results = [results] if results else []

        faces = []
        for item in results:
            calibrated = self.calibrate(item.get("emotion", {}))
            smoothed = self._smooth(calibrated)
            dominant = max(smoothed, key=smoothed.get) if smoothed else "neutral"
            stable, conf = self._stabilize(dominant, smoothed.get(dominant, 0))
            faces.append(
                FaceEmotion(
                    dominant=stable,
                    confidence=round(conf, 2),
                    emotions={k: round(v, 2) for k, v in smoothed.items()},
                    region=item.get("region", {}),
                )
            )

        return VisionResult(
            faces=faces,
            processing_time_ms=round((time.perf_counter() - start) * 1000, 2),
        )


_engine: VisionEngine | None = None


def get_vision() -> VisionEngine:
    global _engine
    if _engine is None:
        _engine = VisionEngine()
    return _engine
