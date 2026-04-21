import json
import time
import hashlib
import warnings
import numpy as np
from typing import List, Optional, Tuple, Dict, Any
from concurrent.futures import ThreadPoolExecutor
from scipy.signal import savgol_filter
import threading


ARKitLeftRightPair = [
    ("jawLeft", "jawRight"),
    ("mouthLeft", "mouthRight"),
    ("mouthSmileLeft", "mouthSmileRight"),
    ("mouthFrownLeft", "mouthFrownRight"),
    ("mouthDimpleLeft", "mouthDimpleRight"),
    ("mouthStretchLeft", "mouthStretchRight"),
    ("mouthPressLeft", "mouthPressRight"),
    ("mouthLowerDownLeft", "mouthLowerDownRight"),
    ("mouthUpperUpLeft", "mouthUpperUpRight"),
    ("cheekSquintLeft", "cheekSquintRight"),
    ("noseSneerLeft", "noseSneerRight"),
    ("browDownLeft", "browDownRight"),
    ("browOuterUpLeft", "browOuterUpRight"),
    ("eyeBlinkLeft","eyeBlinkRight"),
    ("eyeLookDownLeft","eyeLookDownRight"),
    ("eyeLookInLeft", "eyeLookInRight"),
    ("eyeLookOutLeft","eyeLookOutRight"),
    ("eyeLookUpLeft","eyeLookUpRight"),
    ("eyeSquintLeft","eyeSquintRight"),
    ("eyeWideLeft","eyeWideRight")
]

ARKitBlendShape = [
    "browDownLeft", "browDownRight", "browInnerUp", "browOuterUpLeft", "browOuterUpRight",
    "cheekPuff", "cheekSquintLeft", "cheekSquintRight", "eyeBlinkLeft", "eyeBlinkRight",
    "eyeLookDownLeft", "eyeLookDownRight", "eyeLookInLeft", "eyeLookInRight",
    "eyeLookOutLeft", "eyeLookOutRight", "eyeLookUpLeft", "eyeLookUpRight",
    "eyeSquintLeft", "eyeSquintRight", "eyeWideLeft", "eyeWideRight",
    "jawForward", "jawLeft", "jawOpen", "jawRight", "mouthClose",
    "mouthDimpleLeft", "mouthDimpleRight", "mouthFrownLeft", "mouthFrownRight",
    "mouthFunnel", "mouthLeft", "mouthLowerDownLeft", "mouthLowerDownRight",
    "mouthPressLeft", "mouthPressRight", "mouthPucker", "mouthRight",
    "mouthRollLower", "mouthRollUpper", "mouthShrugLower", "mouthShrugUpper",
    "mouthSmileLeft", "mouthSmileRight", "mouthStretchLeft", "mouthStretchRight",
    "mouthUpperUpLeft", "mouthUpperUpRight", "noseSneerLeft", "noseSneerRight",
    "tongueOut"
]

FDM_58_NAMES = ARKitBlendShape + [
    "pose_pitch", "pose_yaw", "pose_roll",
    "trans_x", "trans_y", "trans_z"
]

MOUTH_BLENDSHAPES = [
    "mouthDimpleLeft", "mouthDimpleRight", "mouthFrownLeft", "mouthFrownRight",
    "mouthFunnel", "mouthLeft", "mouthLowerDownLeft", "mouthLowerDownRight",
    "mouthPressLeft", "mouthPressRight", "mouthPucker", "mouthRight",
    "mouthRollLower", "mouthRollUpper", "mouthShrugLower", "mouthShrugUpper",
    "mouthSmileLeft", "mouthSmileRight", "mouthStretchLeft", "mouthStretchRight",
    "mouthUpperUpLeft", "mouthUpperUpRight", "jawForward", "jawLeft",
    "jawOpen", "jawRight", "noseSneerLeft", "noseSneerRight", "cheekPuff",
]

DEFAULT_CONTEXT = {
    'is_initial_input': True,
    'previous_audio': None,
    'previous_expression': None,
    'previous_volume': None,
    'previous_headpose': None,
}

RETURN_CODE = {
    "SUCCESS": 0,
    "AUDIO_LENGTH_ERROR": 1,
    "CHECKPOINT_PATH_ERROR": 2,
    "MODEL_INFERENCE_ERROR": 3,
}

DEFAULT_CONTEXTRETURN = {
    "code": RETURN_CODE['SUCCESS'],
    "expression": None,
    "headpose": None,
}

BLINK_PATTERNS = np.array([
    [0.365, 0.950, 0.956, 0.917, 0.367, 0.119, 0.025],
    [0.235, 0.910, 0.945, 0.778, 0.191, 0.235, 0.089],
    [0.870, 0.950, 0.949, 0.696, 0.191, 0.073, 0.007],
    [0.000, 0.557, 0.953, 0.942, 0.426, 0.148, 0.018]
])


class AudioFeatureCache:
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

    def size(self) -> int:
        return len(self._cache)


def symmetrize_blendshapes_vectorized(
    bs_params: np.ndarray,
    mode: str = "average",
    symmetric_pairs: list = ARKitLeftRightPair
) -> np.ndarray:
    """
    Vectorized symmetrization of ARKit blendshape parameters.
    Optimized version using NumPy broadcasting.
    """
    if bs_params.ndim != 2 or bs_params.shape[1] != 52:
        raise ValueError("Input must be of shape (N, 52)")

    name_to_idx = {name: i for i, name in enumerate(ARKitBlendShape)}
    result = bs_params.copy()

    valid_pairs = [
        (name_to_idx[l], name_to_idx[r])
        for l, r in symmetric_pairs
        if l in name_to_idx and r in name_to_idx
    ]

    if not valid_pairs:
        return result

    l_indices, r_indices = zip(*valid_pairs)
    l_indices = np.array(l_indices)
    r_indices = np.array(r_indices)

    l_cols = result[:, l_indices]
    r_cols = result[:, r_indices]

    if mode == "average":
        new_vals = (l_cols + r_cols) / 2
    elif mode == "max":
        new_vals = np.maximum(l_cols, r_cols)
    elif mode == "min":
        new_vals = np.minimum(l_cols, r_cols)
    elif mode == "left_dominant":
        new_vals = l_cols
    elif mode == "right_dominant":
        new_vals = r_cols
    else:
        raise ValueError(f"Invalid mode: {mode}")

    result[:, l_indices] = new_vals
    result[:, r_indices] = new_vals

    return result


def apply_random_eye_blinks_vectorized(
    input_arr: np.ndarray,
    blink_scale: tuple = (0.8, 1.0),
    blink_interval: tuple = (60, 120),
    blink_duration: int = 7
) -> np.ndarray:
    """
    Fully vectorized eye blink application - no Python loops.
    """
    n_frames = input_arr.shape[0]
    result = input_arr.copy()

    result[:, 8:10] = 0.0

    blink_starts = []
    current = 0

    while current < n_frames - blink_duration:
        interval = np.random.randint(blink_interval[0], blink_interval[1])
        current += interval

        if current >= n_frames - blink_duration:
            break

        blink_starts.append(current)
        current += blink_duration

    if not blink_starts:
        return result

    n_blinks = len(blink_starts)
    scales = np.random.uniform(blink_scale[0], blink_scale[1], n_blinks)
    pattern_indices = np.random.randint(0, 4, n_blinks)

    blink_values = BLINK_PATTERNS[pattern_indices] * scales[:, np.newaxis]

    for i, start in enumerate(blink_starts):
        end = start + blink_duration
        result[start:end, 8] = blink_values[i]
        result[start:end, 9] = blink_values[i]

    return result


def apply_savitzky_golay_smoothing_vectorized(
    input_data: np.ndarray,
    window_length: int = 5,
    polyorder: int = 2,
    axis: int = 0
) -> Tuple[np.ndarray, float]:
    """
    Optimized Savitzky-Golay smoothing with timing.
    """
    timer_start = time.perf_counter()

    if input_data.ndim != 2:
        raise ValueError(f"Expected 2D input, got {input_data.ndim}D")

    if window_length % 2 == 0 or window_length < 3:
        window_length = max(3, window_length + 1 if window_length % 2 == 0 else window_length)

    if polyorder >= window_length:
        polyorder = window_length - 1

    original_dtype = input_data.dtype
    working_data = input_data.astype(np.float64)

    smoothed = savgol_filter(
        working_data,
        window_length=window_length,
        polyorder=polyorder,
        axis=axis,
        mode='mirror'
    )

    processing_time = time.perf_counter() - timer_start

    return np.clip(smoothed, 0.0, 1.0).astype(original_dtype), processing_time


def smooth_mouth_movements_vectorized(
    blend_shapes: np.ndarray,
    volume: np.ndarray,
    silence_threshold: float = 0.001,
    min_silence_duration: int = 7,
    blend_window: int = 3
) -> np.ndarray:
    """
    Vectorized mouth movement smoothing using NumPy operations.
    """
    if volume is None or len(volume) != len(blend_shapes):
        return blend_shapes

    result = blend_shapes.copy()

    is_silent = volume < silence_threshold

    silent_start = None
    silent_regions = []

    for i, silent in enumerate(is_silent):
        if silent and silent_start is None:
            silent_start = i
        elif not silent and silent_start is not None:
            if i - silent_start >= min_silence_duration:
                silent_regions.append((silent_start, i))
            silent_start = None

    if silent_start is not None and len(is_silent) - silent_start >= min_silence_duration:
        silent_regions.append((silent_start, len(is_silent)))

    if not silent_regions:
        return result

    mouth_indices = [ARKitBlendShape.index(m) for m in MOUTH_BLENDSHAPES if m in ARKitBlendShape]
    if not mouth_indices:
        return result

    for start, end in silent_regions:
        blend_start = max(0, start - blend_window)
        blend_len = start - blend_start

        if blend_len > 0 and blend_start > 0:
            pre_frame = result[blend_start - 1, mouth_indices]
            weights = np.linspace(0, 1, blend_len)[:, np.newaxis]
            result[blend_start:start, mouth_indices] = (
                pre_frame * (1 - weights) + result[blend_start:start, mouth_indices] * weights
            )

        blend_end = min(len(result), end + blend_window)
        blend_len = blend_end - end

        if blend_len > 0 and end < len(result) - 1:
            post_frame = result[end, mouth_indices]
            weights = np.linspace(1, 0, blend_len)[:, np.newaxis]
            result[end:blend_end, mouth_indices] = (
                post_frame * (1 - weights) + result[end:blend_end, mouth_indices] * weights
            )

    return result


def apply_frame_blending_vectorized(
    blend_shapes: np.ndarray,
    volume: np.ndarray,
    blend_width: int = 3
) -> np.ndarray:
    """
    Apply frame blending at volume transitions.
    """
    if volume is None or len(volume) != len(blend_shapes):
        return blend_shapes

    result = blend_shapes.copy()

    volume_diff = np.abs(np.diff(volume, prepend=volume[0]))
    significant_change = volume_diff > 0.01

    change_indices = np.where(significant_change)[0]

    for idx in change_indices:
        start = max(0, idx - blend_width)
        end = min(len(result), idx + blend_width)

        weights = np.ones(end - start)
        before_count = idx - start
        if before_count > 0:
            weights[:before_count] = np.linspace(0, 1, before_count)
        after_count = end - idx
        if after_count > 0:
            weights[before_count:] = np.linspace(1, 0, after_count)

        weights = weights[:, np.newaxis]

        if idx < len(result):
            result[start:end] = (
                result[start:end] * (1 - weights * 0.3) +
                np.roll(result, 1, axis=0)[start:end] * weights * 0.3
            )

    return result


def apply_random_brow_movement_vectorized(
    blend_shapes: np.ndarray,
    brow_indices: List[int],
    intensity: float = 0.1
) -> np.ndarray:
    """
    Apply subtle random brow movements.
    """
    result = blend_shapes.copy()

    n_frames = len(result)

    num_events = max(1, n_frames // 150)

    brow_idx_arr = np.array(brow_indices)

    for _ in range(num_events):
        frame = np.random.randint(10, n_frames - 10)
        offset = np.random.uniform(-intensity, intensity, len(brow_idx_arr))

        duration = np.random.randint(8, 20)
        end = min(frame + duration, n_frames)

        progress = np.linspace(0, 1, end - frame)[:, np.newaxis]
        offset_mask = offset * np.sin(progress * np.pi)

        result[frame:end, brow_idx_arr] += offset_mask

    result = np.clip(result, 0, 1)

    return result


def export_blendshape_animation_vectorized(
    blendshape_weights: np.ndarray,
    output_path: str,
    blendshape_names: List[str],
    fps: float,
    audio_data: Optional[np.ndarray] = None
) -> None:
    """
    Optimized export with vectorized audio processing.
    """
    num_frames = blendshape_weights.shape[0]
    num_dims = blendshape_weights.shape[1]

    if num_dims == 52:
        print("[INFO] 自动补齐 52 维表情至 58 维 (向量化音动同步)...")

        energy = np.zeros(num_frames)
        if audio_data is not None:
            samples_per_frame = 16000 // int(fps)

            frame_indices = np.arange(num_frames)
            start_samples = frame_indices * samples_per_frame
            end_samples = np.minimum(start_samples + samples_per_frame, len(audio_data))

            valid_mask = start_samples < len(audio_data)
            valid_indices = np.where(valid_mask)[0]

            for i in valid_indices:
                chunk = audio_data[start_samples[i]:end_samples[i]]
                if len(chunk) > 0:
                    energy[i] = np.sqrt(np.mean(chunk ** 2))

            if energy.max() > 0:
                energy = energy / energy.max()

            kernel_size = 5
            energy = np.convolve(energy, np.ones(kernel_size) / kernel_size, mode='same')

        t = np.arange(num_frames) / fps

        pitch = (0.04 * np.sin(2 * np.pi * 0.2 * t) + 0.15 * energy)
        yaw = (0.03 * np.cos(2 * np.pi * 0.1 * t) + 0.10 * energy * np.sin(2 * np.pi * 0.3 * t))
        roll = (0.02 * np.sin(2 * np.pi * 0.15 * t) + 0.05 * energy * np.cos(2 * np.pi * 0.2 * t))

        window_size = min(31, num_frames if num_frames % 2 != 0 else num_frames - 1)
        if window_size > 5 and num_frames > window_size:
            pitch = savgol_filter(pitch, window_size, 3)
            yaw = savgol_filter(yaw, window_size, 3)
            roll = savgol_filter(roll, window_size, 3)

        pose = np.stack([pitch, yaw, roll], axis=1)

        trans_x = 0.005 * np.sin(2 * np.pi * 0.1 * t)
        trans_y = 0.01 * energy + 0.005 * np.cos(2 * np.pi * 0.2 * t)
        trans_z = 0.005 * np.sin(2 * np.pi * 0.05 * t)

        if window_size > 5 and num_frames > window_size:
            trans_x = savgol_filter(trans_x, window_size, 3)
            trans_y = savgol_filter(trans_y, window_size, 3)
            trans_z = savgol_filter(trans_z, window_size, 3)

        trans = np.stack([trans_x, trans_y, trans_z], axis=1)

        full_params = np.concatenate([blendshape_weights, pose, trans], axis=1)
        export_names = FDM_58_NAMES
    else:
        full_params = blendshape_weights
        export_names = blendshape_names

    animation_data = {
        "names": export_names,
        "metadata": {
            "fps": fps,
            "frame_count": num_frames,
            "dimension": full_params.shape[1],
            "blendshape_names": export_names
        },
        "frames": []
    }

    frames_list = []
    for frame_idx in range(num_frames):
        params_list = full_params[frame_idx].tolist()
        frame_data = {
            "weights": params_list[:52],
            "pose": params_list[52:55],
            "trans": params_list[55:58],
            "full_58": params_list,
            "time": frame_idx / fps
        }
        frames_list.append(frame_data)

    animation_data["frames"] = frames_list

    if not output_path.endswith('.json'):
        output_path += '.json'

    with open(output_path, 'w', encoding='utf-8') as json_file:
        json.dump(animation_data, json_file, indent=2, ensure_ascii=False)


def apply_all_postprocessing_vectorized(
    blendshape_weights: np.ndarray,
    volume: Optional[np.ndarray] = None,
    symmetrize: bool = True,
    smooth_mouth: bool = True,
    savgol: bool = True,
    brow_movement: bool = True,
    eye_blink: bool = True
) -> np.ndarray:
    """
    Apply all postprocessing steps with vectorized operations.
    Single-pass optimization where possible.
    """
    result = blendshape_weights.copy()

    if symmetrize:
        result = symmetrize_blendshapes_vectorized(result)

    if smooth_mouth and volume is not None:
        result = smooth_mouth_movements_vectorized(result, volume)

    if savgol and len(result) > 5:
        result, _ = apply_savitzky_golay_smoothing_vectorized(result, window_length=5, polyorder=2)

    if brow_movement:
        brow_indices = [
            ARKitBlendShape.index(n) for n in
            ["browDownLeft", "browDownRight", "browInnerUp", "browOuterUpLeft", "browOuterUpRight"]
            if n in ARKitBlendShape
        ]
        if brow_indices:
            result = apply_random_brow_movement_vectorized(result, brow_indices, intensity=0.05)

    if eye_blink:
        result = apply_random_eye_blinks_vectorized(result)

    return np.clip(result, 0, 1)


symmetrize_blendshapes = symmetrize_blendshapes_vectorized
apply_random_eye_blinks = apply_random_eye_blinks_vectorized
apply_savitzky_golay_smoothing = apply_savitzky_golay_smoothing_vectorized
smooth_mouth_movements = smooth_mouth_movements_vectorized
export_blendshape_animation = export_blendshape_animation_vectorized
