"""TTS 引擎：Edge TTS 封装，12 情感预设。"""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from pathlib import Path

from core.settings import get_settings

logger = logging.getLogger(__name__)

EMOTION_PRESETS: dict[str, dict] = {
    "neutral": {
        "name": "中性",
        "desc": "平静、自然",
        "rate": "+0%",
        "pitch": "+0Hz",
        "volume": "+0%",
    },
    "happy": {
        "name": "开心",
        "desc": "快乐、喜悦",
        "rate": "+15%",
        "pitch": "+10Hz",
        "volume": "+10%",
    },
    "sad": {
        "name": "悲伤",
        "desc": "难过、低落",
        "rate": "-15%",
        "pitch": "-10Hz",
        "volume": "-10%",
    },
    "angry": {
        "name": "生气",
        "desc": "愤怒、不满",
        "rate": "+20%",
        "pitch": "+15Hz",
        "volume": "+20%",
    },
    "gentle": {
        "name": "温柔",
        "desc": "温和、关怀",
        "rate": "-10%",
        "pitch": "+5Hz",
        "volume": "-10%",
    },
    "caring": {
        "name": "关心",
        "desc": "关怀、体贴",
        "rate": "-8%",
        "pitch": "+8Hz",
        "volume": "-5%",
    },
    "encouraging": {
        "name": "鼓励",
        "desc": "激励、支持",
        "rate": "+10%",
        "pitch": "+15Hz",
        "volume": "+15%",
    },
    "comforting": {
        "name": "安慰",
        "desc": "抚慰、同情",
        "rate": "-12%",
        "pitch": "+3Hz",
        "volume": "-8%",
    },
    "excited": {
        "name": "兴奋",
        "desc": "激动、振奋",
        "rate": "+25%",
        "pitch": "+20Hz",
        "volume": "+15%",
    },
    "calm": {
        "name": "平静",
        "desc": "安宁、放松",
        "rate": "-20%",
        "pitch": "-5Hz",
        "volume": "-15%",
    },
    "warm": {"name": "温暖", "desc": "温馨、亲切", "rate": "-5%", "pitch": "+8Hz", "volume": "+0%"},
    "serious": {
        "name": "严肃",
        "desc": "认真、郑重",
        "rate": "-10%",
        "pitch": "-8Hz",
        "volume": "+5%",
    },
}

AVAILABLE_VOICES: list[str] = [
    "zh-CN-XiaoxiaoNeural",
    "zh-CN-XiaoyiNeural",
    "zh-CN-YunjianNeural",
    "zh-CN-YunxiNeural",
    "zh-CN-YunxiaNeural",
    "zh-CN-YunyangNeural",
    "zh-CN-liaoning-XiaobeiNeural",
    "zh-CN-shaanxi-XiaoniNeural",
]

DEFAULT_VOICE = "zh-CN-XiaoxiaoNeural"


@dataclass
class TTSResult:
    audio_path: str
    text: str
    emotion: str
    voice: str
    duration: float


def estimate_duration(text: str) -> float:
    """按中文语速估算时长（秒）。"""
    return round(len(text) / 5.0, 2)


class TTSEngine:
    async def synthesize(
        self,
        text: str,
        emotion: str = "neutral",
        voice: str = DEFAULT_VOICE,
        output_dir: Path | None = None,
        filename: str | None = None,
    ) -> TTSResult:
        if not text.strip():
            from core.errors import InvalidInput

            raise InvalidInput("文本不能为空")

        try:
            import edge_tts
        except ImportError as exc:
            from core.errors import ModelUnavailable

            raise ModelUnavailable("edge-tts 未安装") from exc

        preset = EMOTION_PRESETS.get(emotion, EMOTION_PRESETS["neutral"])
        target_dir = output_dir or (get_settings().output_dir / "tts")
        target_dir.mkdir(parents=True, exist_ok=True)
        out_path = target_dir / (filename or f"tts_{uuid.uuid4().hex[:12]}.mp3")

        communicate = edge_tts.Communicate(
            text,
            voice,
            rate=preset["rate"],
            pitch=preset["pitch"],
            volume=preset["volume"],
        )
        await communicate.save(str(out_path))
        logger.info("TTS 合成完成: %s (%d 字, %s)", out_path.name, len(text), emotion)

        return TTSResult(
            audio_path=str(out_path),
            text=text,
            emotion=emotion,
            voice=voice,
            duration=estimate_duration(text),
        )


_engine: TTSEngine | None = None


def get_tts() -> TTSEngine:
    global _engine
    if _engine is None:
        _engine = TTSEngine()
    return _engine
