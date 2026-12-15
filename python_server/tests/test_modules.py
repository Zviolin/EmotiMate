"""模块功能测试：ASR / TTS / Vision / RAG / FDM。

不依赖外部网络的模块用真实调用；依赖模型的用可用性检查。
"""

from __future__ import annotations

import pytest


class TestTTS:
    async def test_emotions_list(self):
        from ml.tts import EMOTION_PRESETS

        assert len(EMOTION_PRESETS) == 12
        assert "happy" in EMOTION_PRESETS
        assert "comforting" in EMOTION_PRESETS

    async def test_synthesize_creates_file(self, tmp_path):
        from ml.tts import TTSEngine

        engine = TTSEngine()
        result = await engine.synthesize(
            "你好，我是情感陪护助手。", emotion="gentle", output_dir=tmp_path
        )
        assert result.audio_path
        from pathlib import Path

        audio = Path(result.audio_path)
        assert audio.exists()
        assert audio.stat().st_size > 0
        assert result.emotion == "gentle"

    async def test_empty_text_rejected(self):
        from core.errors import InvalidInput
        from ml.tts import TTSEngine

        with pytest.raises(InvalidInput):
            await TTSEngine().synthesize("   ")


class TestRAG:
    def test_index_builds(self):
        from ml.rag import RAGIndex

        text = "### 焦虑\n如何缓解焦虑\n### 抑郁\n抑郁的识别\n### 压力\n压力管理"
        index = RAGIndex.build(text)
        assert len(index.chunks) >= 1

    def test_retrieve_finds_keyword(self):
        from ml.rag import RAGIndex

        text = "### 焦虑\n考试前很焦虑怎么办。\n### 工作\n工作压力大。" * 3
        index = RAGIndex.build(text)
        chunks = index.retrieve("我考试很焦虑", top_k=2)
        assert chunks

    def test_context_for_returns_string(self):
        from ml.rag import RAGEngine

        engine = RAGEngine()
        ctx = engine.context_for("我最近很焦虑", top_k=2)
        assert isinstance(ctx, str)

    def test_status(self):
        from ml.rag import get_rag

        status = get_rag().status
        assert "chunk_count" in status
        assert "keyword_count" in status


class TestVision:
    def test_calibrate_reduces_false_sad(self):
        """中立分高时，悲伤分应被压制（防假悲伤）。"""
        from ml.vision import VisionEngine

        raw = {
            "neutral": 60,
            "sad": 20,
            "happy": 10,
            "angry": 5,
            "fear": 3,
            "surprise": 2,
            "disgust": 0,
        }
        adj = VisionEngine.calibrate(raw)
        assert adj["sad"] < raw["sad"]

    def test_calibrate_boosts_angry_over_happy(self):
        """开心与愤怒同时高时，愤怒应被放大（防咬牙变开心）。"""
        from ml.vision import VisionEngine

        raw = {
            "happy": 50,
            "angry": 20,
            "neutral": 10,
            "sad": 5,
            "fear": 5,
            "surprise": 5,
            "disgust": 5,
        }
        adj = VisionEngine.calibrate(raw)
        assert adj["angry"] > raw["angry"]
        assert adj["happy"] < raw["happy"]

    def test_reset_clears_state(self):
        from ml.vision import VisionEngine

        engine = VisionEngine()
        engine._buffer.append({"happy": 1.0})
        engine.reset()
        assert len(engine._buffer) == 0


class TestASR:
    def test_engine_is_singleton(self):
        from ml.asr import ASREngine

        assert ASREngine() is ASREngine()

    def test_health_reports_state(self):
        from ml.asr import get_asr

        assert isinstance(get_asr().is_loaded, bool)


class TestFDM:
    def test_script_exists(self):
        from ml.fdm import LAM_SCRIPT

        assert LAM_SCRIPT.exists()

    def test_58_dimension_names(self):
        import importlib.util

        from ml.fdm import LAM_SCRIPT

        spec = importlib.util.spec_from_file_location("lam_infer", LAM_SCRIPT)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        assert len(mod.FDM_58_NAMES) == 58
        assert mod.FDM_58_NAMES[0] == "browDownLeft"
        assert mod.FDM_58_NAMES[52:55] == ["pose_pitch", "pose_yaw", "pose_roll"]
        assert mod.FDM_58_NAMES[55:58] == ["trans_x", "trans_y", "trans_z"]
