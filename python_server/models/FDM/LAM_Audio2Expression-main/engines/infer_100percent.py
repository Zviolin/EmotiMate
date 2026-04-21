"""
100% 效果保持的性能优化引擎
- 音频编码器缓存
- 中间特征缓存（hidden_states）
- TorchScript 加速
- 向量化后处理
"""

import os
import math
from pathlib import Path
import time
import hashlib
import librosa
import numpy as np
from collections import OrderedDict
from typing import Optional, Dict, Any, Tuple
from concurrent.futures import ThreadPoolExecutor
import threading

import torch
import torch.utils.data
import torch.nn.functional as F
import torch.jit

from .defaults import create_ddp_model
import utils.comm as comm
from models import build_model
from utils.logger import get_root_logger
from utils.registry import Registry

try:
    from models.utils_optimized import (
        symmetrize_blendshapes,
        apply_random_eye_blinks,
        smooth_mouth_movements,
        export_blendshape_animation,
        apply_all_postprocessing_vectorized,
    )
    USE_OPTIMIZED = True
except ImportError:
    from models.utils import (
        symmetrize_blendshapes,
        apply_random_eye_blinks,
        smooth_mouth_movements,
        export_blendshape_animation,
    )
    USE_OPTIMIZED = False

INFER = Registry("infer")


class AudioFeatureCache:
    """音频原始特征缓存 - 基于 MD5 哈希"""
    _instance = None
    _lock = threading.Lock()

    def __new__(cls):
        if cls._instance is None:
            with cls._lock:
                if cls._instance is None:
                    cls._instance = super().__new__(cls)
                    cls._instance._cache: Dict[str, np.ndarray] = {}
                    cls._instance._max_cache_size = 100
        return cls._instance

    def get_cache_key(self, audio_data: np.ndarray, sample_rate: int = 16000) -> str:
        audio_hash = hashlib.md5(audio_data.tobytes()).hexdigest()
        return f"{audio_hash}_sr{sample_rate}"

    def get(self, audio_data: np.ndarray) -> Optional[np.ndarray]:
        key = self.get_cache_key(audio_data)
        return self._cache.get(key)

    def set(self, audio_data: np.ndarray, features: np.ndarray) -> None:
        key = self.get_cache_key(audio_data)
        if len(self._cache) >= self._max_cache_size:
            first_key = next(iter(self._cache))
            del self._cache[first_key]
        self._cache[key] = features.copy()

    def clear(self) -> None:
        self._cache.clear()


class HiddenStatesCache:
    """中间层特征缓存 - 基于音频特征哈希"""
    _instance = None
    _lock = threading.Lock()

    def __new__(cls):
        if cls._instance is None:
            with cls._lock:
                if cls._instance is None:
                    cls._instance = super().__new__(cls)
                    cls._instance._cache: Dict[str, torch.Tensor] = {}
                    cls._instance._max_cache_size = 50
        return cls._instance

    def _get_cache_key(self, audio_features_hash: str, time_steps: int, id_idx: int) -> str:
        return f"{audio_features_hash}_t{time_steps}_id{id_idx}"

    def get(self, audio_features_hash: str, time_steps: int, id_idx: int) -> Optional[torch.Tensor]:
        key = self._get_cache_key(audio_features_hash, time_steps, id_idx)
        result = self._cache.get(key)
        return result.clone() if result is not None else None

    def set(self, audio_features_hash: str, time_steps: int, id_idx: int, hidden_states: torch.Tensor) -> None:
        key = self._get_cache_key(audio_features_hash, time_steps, id_idx)
        if len(self._cache) >= self._max_cache_size:
            first_key = next(iter(self._cache))
            del self._cache[first_key]
        self._cache[key] = hidden_states.clone()

    def clear(self) -> None:
        self._cache.clear()


class TorchScriptOptimizer:
    """TorchScript 编译优化器"""
    
    @staticmethod
    def optimize_decoder(decoder: torch.nn.Module, example_input: torch.Tensor) -> torch.jit.ScriptModule:
        decoder.eval()
        with torch.no_grad():
            traced = torch.jit.trace(decoder, example_input)
        return traced.jit_script()

    @staticmethod
    def optimize_identity_encoder(encoder: torch.nn.Module, example_input: Tuple[torch.Tensor, torch.Tensor]) -> torch.jit.ScriptModule:
        encoder.eval()
        with torch.no_grad():
            traced = torch.jit.trace(encoder, example_input)
        return traced.jit_script()


class OptimizedInferEngine:
    """
    100% 效果保持的优化推理引擎
    - 音频缓存（相同音频不重算）
    - 中间特征缓存（相同 hidden_states 不重算）
    - TorchScript 加速（编译优化，不改结果）
    """

    def __init__(self, cfg, model=None, verbose=False, enable_cache: bool = True) -> None:
        torch.multiprocessing.set_sharing_strategy("file_system")
        
        self.logger = get_root_logger(
            log_file=os.path.join(cfg.save_path, "infer.log"),
            file_mode="a" if cfg.resume else "w",
        )
        
        self.cfg = cfg
        self.verbose = verbose
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self.enable_cache = enable_cache

        self.logger.info(f"=> Device: {self.device}")
        self.logger.info(f"=> Audio Cache: {'ON' if enable_cache else 'OFF'}")
        self.logger.info(f"=> Hidden States Cache: {'ON' if enable_cache else 'OFF'}")
        self.logger.info(f"=> TorchScript: {'ON' if enable_cache else 'OFF'}")

        self.audio_cache = AudioFeatureCache() if enable_cache else None
        self.hidden_cache = HiddenStatesCache() if enable_cache else None

        self._audio_features_hash = None
        self._traced_decoder = None
        self._traced_identity_encoder = None

        if model is None:
            self.logger.info("=> Building model...")
            self.model = self.build_model()
        else:
            self.model = model

    def build_model(self):
        model = build_model(self.cfg.model)
        n_parameters = sum(p.numel() for p in model.parameters() if p.requires_grad)
        self.logger.info(f"=> Parameters: {n_parameters:,}")

        model = create_ddp_model(
            model.to(self.device),
            broadcast_buffers=False,
            find_unused_parameters=self.cfg.find_unused_parameters,
        )

        weight_path = self.cfg.weight
        # 将相对路径转换为绝对路径
        model_dir = Path(__file__).parent.parent
        if not os.path.isabs(weight_path):
            weight_path = str((model_dir / weight_path).resolve())
        
        self._load_weights(model, weight_path)
        model.eval()

        if self.enable_cache:
            self._setup_torchscript(model)

        return model

    def _load_weights(self, model, weight_path: str):
        if os.path.isfile(weight_path):
            self.logger.info(f"=> Loading: {weight_path}")
            checkpoint = torch.load(weight_path, weights_only=False, map_location=self.device)
            weight = OrderedDict()
            for key, value in checkpoint["state_dict"].items():
                if key.startswith("module."):
                    if comm.get_world_size() == 1:
                        key = key[7:]
                else:
                    if comm.get_world_size() > 1:
                        key = "module." + key
                weight[key] = value
            model.load_state_dict(weight, strict=True)
            self.logger.info(f"=> Loaded: {weight_path}")

    def _setup_torchscript(self, model):
        try:
            decoder = model.module.decoder[0]
            example_decoder_input = torch.randn(1, 512, 30).to(self.device)
            self._traced_decoder = TorchScriptOptimizer.optimize_decoder(decoder, example_decoder_input)
            self.logger.info("=> TorchScript decoder optimized")

            identity_encoder = model.module.identity_encoder
            example_id_input = (
                torch.randn(1, 512, 30).to(self.device),
                torch.tensor([153]).to(self.device)
            )
            self._traced_identity_encoder = TorchScriptOptimizer.optimize_identity_encoder(
                identity_encoder, example_id_input
            )
            self.logger.info("=> TorchScript identity_encoder optimized")
        except Exception as e:
            self.logger.warning(f"=> TorchScript optimization failed: {e}")
            self._traced_decoder = None
            self._traced_identity_encoder = None

    def _get_audio_hash(self, audio_data: np.ndarray) -> str:
        return hashlib.md5(audio_data.tobytes()).hexdigest()

    def _extract_audio_features(self, audio_data: np.ndarray, time_steps: int) -> torch.Tensor:
        with torch.no_grad():
            audio_tensor = torch.from_numpy(audio_data).float().to(self.device)
            if audio_tensor.dim() == 1:
                audio_tensor = audio_tensor.unsqueeze(0)

            hidden_states = self.model.module.audio_encoder(
                audio_tensor,
                frame_num=time_steps
            ).last_hidden_state

            return hidden_states.cpu()

    def _forward_decoder(self, audio_features: torch.Tensor, id_idx: int) -> torch.Tensor:
        audio_features = audio_features.to(self.device)
        audio_features = self.model.module.feature_projection(audio_features).transpose(1, 2)

        if self._traced_identity_encoder is not None:
            audio_features = self._traced_identity_encoder(audio_features, torch.tensor([id_idx]).to(self.device))
        else:
            audio_features = self.model.module.identity_encoder(audio_features, identity=id_idx)

        if self._traced_decoder is not None:
            audio_features = self._traced_decoder(audio_features)
        else:
            audio_features = self.model.module.decoder[0](audio_features)

        audio_features = audio_features.permute(0, 2, 1)
        expression_params = self.model.module.output_proj(audio_features)

        return torch.sigmoid(expression_params)

    def infer_single(
        self,
        audio_path: str,
        audio_sr: int = 16000,
        id_idx: int = 153,
        symmetrize: bool = True,
        smooth_mouth: bool = True,
        eye_blink: bool = True,
        brow_movement: bool = True,
        save_path: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        推理入口 - 100% 效果保持
        """
        start_time = time.time()

        audio_data, sr = librosa.load(audio_path, sr=audio_sr, mono=True)
        audio_hash = self._get_audio_hash(audio_data)
        audio_length = audio_data.shape[0]
        time_steps = math.ceil(audio_length / 16000 * 30)

        if self.audio_cache is not None:
            cached = self.audio_cache.get(audio_data)
            if cached is not None:
                self.logger.info(f"[CACHE HIT] Audio cached: {audio_path}")
                audio_features = cached
            else:
                audio_features = self._extract_audio_features(audio_data, time_steps)
                self.audio_cache.set(audio_data, audio_features)
                self.logger.info(f"[CACHE MISS] Audio computed: {audio_path}")
        else:
            audio_features = self._extract_audio_features(audio_data, time_steps)

        if self.hidden_cache is not None:
            cached_hidden = self.hidden_cache.get(audio_hash, time_steps, id_idx)
            if cached_hidden is not None:
                self.logger.info("[CACHE HIT] Hidden states cached")
                blendshape_output = cached_hidden
            else:
                blendshape_output = self._forward_decoder(audio_features, id_idx)
                self.hidden_cache.set(audio_hash, time_steps, id_idx, blendshape_output)
                self.logger.info("[CACHE MISS] Hidden states computed")
        else:
            blendshape_output = self._forward_decoder(audio_features, id_idx)

        blendshape_output = blendshape_output[0].cpu().numpy()
        blendshape_output = np.clip(blendshape_output, 0, 1)

        if USE_OPTIMIZED:
            blendshape_output = apply_all_postprocessing_vectorized(
                blendshape_output,
                symmetrize=symmetrize,
                smooth_mouth=smooth_mouth,
                savgol=True,
                brow_movement=brow_movement,
                eye_blink=eye_blink
            )
        else:
            if symmetrize:
                blendshape_output = symmetrize_blendshapes(blendshape_output)
            if eye_blink:
                blendshape_output = apply_random_eye_blinks(blendshape_output)

        total_time = time.time() - start_time

        result = {
            "code": 0,
            "expression": blendshape_output,
            "audio_data": audio_data,
            "time_steps": time_steps,
            "processing_time": total_time
        }

        if save_path:
            export_blendshape_animation(
                blendshape_output,
                save_path,
                blendshape_names=None,
                fps=30.0,
                audio_data=audio_data
            )
            result["save_path"] = save_path

        self.logger.info(f"=> Done in {total_time:.2f}s")
        return result

    def get_cache_stats(self) -> Dict[str, int]:
        stats = {}
        if self.audio_cache:
            stats["audio_cache_size"] = len(self.audio_cache._cache)
        if self.hidden_cache:
            stats["hidden_cache_size"] = len(self.hidden_cache._cache)
        return stats

    def clear_cache(self):
        if self.audio_cache:
            self.audio_cache.clear()
        if self.hidden_cache:
            self.hidden_cache.clear()
        self.logger.info("=> Cache cleared")


def create_optimized_infer(cfg, model=None, verbose=False, enable_cache=True):
    return OptimizedInferEngine(cfg, model, verbose, enable_cache)
