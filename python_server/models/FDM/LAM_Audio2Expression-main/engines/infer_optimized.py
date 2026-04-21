"""
Optimized Inference Engine for LAM_Audio2Expression
- Audio Feature Caching
- Vectorized Postprocessing
- Performance optimizations
"""

import os
from pathlib import Path
import math
import time
import hashlib
import librosa
import numpy as np
from collections import OrderedDict
from typing import Optional, Dict, Any

import torch
import torch.utils.data
import torch.nn.functional as F

from .defaults import create_ddp_model
import utils.comm as comm
from models import build_model
from utils.logger import get_root_logger
from utils.registry import Registry

try:
    from models.utils_optimized import (
        AudioFeatureCache,
        symmetrize_blendshapes,
        apply_random_eye_blinks,
        apply_savitzky_golay_smoothing,
        smooth_mouth_movements,
        export_blendshape_animation,
        apply_all_postprocessing_vectorized,
    )
    USE_OPTIMIZED = True
except ImportError:
    from models.utils import (
        symmetrize_blendshapes,
        apply_random_eye_blinks,
        apply_savitzky_golay_smoothing,
        smooth_mouth_movements,
        export_blendshape_animation,
    )
    USE_OPTIMIZED = False

INFER = Registry("infer")


class AudioEncoderCache:
    """
    Cache for audio encoder features to avoid recomputation.
    Uses MD5 hash of audio data as cache key.
    """

    def __init__(self, max_cache_size: int = 100):
        self._cache: Dict[str, torch.Tensor] = {}
        self._max_cache_size = max_cache_size
        self._access_order = []
        self._hit_count = 0
        self._miss_count = 0

    def _get_cache_key(self, audio_data: np.ndarray, sample_rate: int = 16000) -> str:
        audio_hash = hashlib.md5(audio_data.tobytes()).hexdigest()
        return f"{audio_hash}_sr{sample_rate}"

    def get(self, audio_data: np.ndarray) -> Optional[torch.Tensor]:
        key = self._get_cache_key(audio_data)
        if key in self._cache:
            self._hit_count += 1
            self._access_order.remove(key)
            self._access_order.append(key)
            return self._cache[key].clone()
        self._miss_count += 1
        return None

    def put(self, audio_data: np.ndarray, features: torch.Tensor) -> None:
        key = self._get_cache_key(audio_data)
        if key in self._cache:
            return

        if len(self._cache) >= self._max_cache_size:
            oldest_key = self._access_order.pop(0)
            del self._cache[oldest_key]

        self._cache[key] = features.clone()
        self._access_order.append(key)

    def clear(self) -> None:
        self._cache.clear()
        self._access_order.clear()
        self._hit_count = 0
        self._miss_count = 0

    def get_stats(self) -> Dict[str, int]:
        total = self._hit_count + self._miss_count
        hit_rate = self._hit_count / total if total > 0 else 0
        return {
            "hits": self._hit_count,
            "misses": self._miss_count,
            "hit_rate": hit_rate,
            "cache_size": len(self._cache)
        }


class OptimizedInferBase:
    """Optimized inference base class with caching support."""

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

        self.logger.info(f"=> Using device: {self.device}")
        self.logger.info(f"=> Audio encoder cache: {'enabled' if enable_cache else 'disabled'}")

        self.audio_cache = AudioEncoderCache(max_cache_size=100) if enable_cache else None

        if model is None:
            self.logger.info("=> Building model ...")
            self.model = self.build_model()
        else:
            self.model = model

    def build_model(self):
        model = build_model(self.cfg.model)
        n_parameters = sum(p.numel() for p in model.parameters() if p.requires_grad)
        self.logger.info(f"=> Num params: {n_parameters:,}")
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
        
        if os.path.isfile(weight_path):
            self.logger.info(f"=> Loading weight: {weight_path}")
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
            self.logger.info(f"=> Loaded weight: {weight_path}")
        elif os.path.isdir(weight_path):
            self.logger.info(f"=> Loading weight from directory: {weight_path}")
            data_pkl = os.path.join(weight_path, "data.pkl")
            if os.path.isfile(data_pkl):
                from models.utils import _rebuild_tensor
                serialization_id_path = os.path.join(weight_path, ".data", "serialization_id")
                if os.path.exists(serialization_id_path):
                    with open(serialization_id_path, 'r') as f:
                        serialization_id = f.read().strip()
                    data_dir = weight_path
                    dtype_map = {
                        'FloatStorage': (np.float32, 4, torch.float32),
                        'IntStorage': (np.int32, 4, torch.int32),
                        'LongStorage': (np.int64, 8, torch.int64),
                        'ByteStorage': (np.uint8, 1, torch.uint8),
                        'HalfStorage': (np.float16, 2, torch.float16),
                    }
                    storage_cache = {}

                    def persistent_load(saved_id):
                        if isinstance(saved_id, str) and saved_id == serialization_id:
                            return os.path.join(data_dir, ".data")
                        if isinstance(saved_id, tuple) and len(saved_id) >= 5:
                            storage_type = saved_id[1]
                            storage_index = saved_id[2]
                            cache_key = (id(storage_type), storage_index)
                            if cache_key in storage_cache:
                                return storage_cache[cache_key]
                            data_file = os.path.join(data_dir, "data", str(storage_index))
                            type_name = storage_type.__name__
                            np_dtype, element_size, torch_dtype = dtype_map.get(type_name, (np.float32, 4, torch.float32))
                            with open(data_file, 'rb') as f:
                                raw = f.read()
                            arr = np.frombuffer(raw, dtype=np_dtype).copy()
                            tensor = torch.from_numpy(arr).view(torch_dtype)
                            typed_storage = tensor.storage()
                            untyped = typed_storage._untyped_storage
                            storage_cache[cache_key] = untyped
                            return untyped
                        raise RuntimeError(f"Unknown persistent ID: {saved_id}")

                    def patched_rebuild_tensor(storage, storage_offset, size, stride):
                        if hasattr(storage, 'dtype'):
                            return _rebuild_tensor(storage, storage_offset, size, stride)
                        else:
                            untyped = storage
                            type_str = str(untyped.type()) if hasattr(untyped, 'type') else ''
                            if 'FloatStorage' in type_str:
                                dtype = torch.float32
                            elif 'LongStorage' in type_str:
                                dtype = torch.int64
                            else:
                                dtype = torch.float32
                            return torch.tensor([], dtype=dtype).set_(torch.UntypedStorage.from_proto(untyped), storage_offset, size, stride)

                    torch._utils._rebuild_tensor = patched_rebuild_tensor
                    torch.serialization.add_safe_globals([torch.Tensor])

                    checkpoint = torch.load(data_pkl, map_location='cpu', weights_only=False)
                    model.load_state_dict(checkpoint["state_dict"], strict=True)
                    self.logger.info(f"=> Loaded checkpoint from {data_pkl}")

        model.eval()
        return model

    def preprocess_audio(self, audio_path: str, audio_sr: int = 16000):
        """Load and preprocess audio with caching support."""
        if not os.path.exists(audio_path):
            raise FileNotFoundError(f"Audio file not found: {audio_path}")

        audio_data, sr = librosa.load(audio_path, sr=audio_sr, mono=True)

        if self.audio_cache is not None:
            cached = self.audio_cache.get(audio_data)
            if cached is not None:
                self.logger.info(f"[CACHE HIT] Audio features cached for: {audio_path}")
                return audio_data, cached

        return audio_data, None

    def _extract_audio_features(self, audio_data: np.ndarray, time_steps: int):
        """Extract audio features using the encoder."""
        with torch.no_grad():
            audio_tensor = torch.from_numpy(audio_data).float().to(self.device)
            if audio_tensor.dim() == 1:
                audio_tensor = audio_tensor.unsqueeze(0)

            hidden_states = self.model.module.audio_encoder(
                audio_tensor,
                frame_num=time_steps
            ).last_hidden_state

            return hidden_states.cpu()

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
        use_optimized_postprocess: bool = True
    ) -> Dict[str, Any]:
        """
        Optimized single audio inference with caching and vectorized postprocessing.
        """
        start_time = time.time()
        self.logger.info(f"=> Processing: {audio_path}")

        audio_data, cached_features = self.preprocess_audio(audio_path, audio_sr)

        audio_length = audio_data.shape[0]
        time_steps = math.ceil(audio_length / 16000 * 30)

        if cached_features is not None:
            audio_features = cached_features
            self.logger.info("[CACHE] Using cached audio features")
        else:
            audio_features = self._extract_audio_features(audio_data, time_steps)

            if self.audio_cache is not None:
                self.audio_cache.put(audio_data, audio_features)

        audio_features = audio_features.to(self.device)

        input_dict = {
            'input_audio_array': audio_features[0].transpose(0, 1).unsqueeze(0),
            'time_steps': time_steps,
            'id_idx': id_idx
        }

        with torch.no_grad():
            output = self.model.module(input_dict)
            blendshape_output = output['out'][0].cpu().numpy()

        blendshape_output = np.clip(blendshape_output, 0, 1)

        if use_optimized_postprocess and USE_OPTIMIZED:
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
            if smooth_mouth:
                volume = np.abs(audio_data)
                blendshape_output = smooth_mouth_movements(blendshape_output, volume)
            if symmetrize:
                blendshape_output = symmetrize_blendshapes(blendshape_output)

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

        cache_stats = self.audio_cache.get_stats() if self.audio_cache else {}
        self.logger.info(f"=> Done in {total_time:.2f}s | Cache stats: {cache_stats}")

        return result


class OptimizedStreamingInfer(OptimizedInferBase):
    """Streaming inference optimized version."""

    def __init__(self, cfg, model=None, verbose=False, enable_cache: bool = True) -> None:
        super().__init__(cfg, model, verbose, enable_cache)
        self.previous_audio = None
        self.previous_expression = None

    def infer_streaming(
        self,
        audio_chunk: np.ndarray,
        id_idx: int = 153,
        context_frames: int = 10
    ) -> np.ndarray:
        """Process streaming audio chunk."""
        if self.previous_audio is None:
            self.previous_audio = np.zeros(16000 * context_frames // 30)
            self.previous_expression = np.zeros((52,))

        combined_audio = np.concatenate([self.previous_audio, audio_chunk])

        if len(combined_audio) < 16000 * context_frames // 30:
            return self.previous_expression

        time_steps = math.ceil(len(combined_audio) / 16000 * 30)
        audio_features = self._extract_audio_features(combined_audio, time_steps)

        input_dict = {
            'input_audio_array': audio_features[0].transpose(0, 1).unsqueeze(0),
            'time_steps': time_steps,
            'id_idx': id_idx
        }

        with torch.no_grad():
            output = self.model.module(input_dict)
            blendshape_output = output['out'][0].cpu().numpy()[-1]

        blendshape_output = np.clip(blendshape_output, 0, 1)

        self.previous_audio = audio_chunk
        self.previous_expression = blendshape_output

        return blendshape_output

    def reset_streaming(self):
        """Reset streaming state."""
        self.previous_audio = None
        self.previous_expression = None


def create_optimized_infer(cfg, model=None, verbose=False, enable_cache=True):
    """Factory function to create optimized inference."""
    return OptimizedStreamingInfer(cfg, model, verbose, enable_cache)
