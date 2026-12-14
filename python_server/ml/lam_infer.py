"""LAM 音频驱动表情推理（子进程入口）。

用法: python ml/lam_infer.py <audio_path>
输出: 最后一行打印 INFERENCE_COMPLETE，下一行是 JSON 结果。

58 维 = 52 blendshape + 3 pose + 3 translation（赛题评分点，不可改动维度顺序）。
"""

from __future__ import annotations

import json
import os
import sys
import tempfile
from pathlib import Path

LAM_DIR = Path(__file__).resolve().parent.parent / "models" / "FDM" / "LAM_Audio2Expression-main"

FDM_58_NAMES = [
    "browDownLeft",
    "browDownRight",
    "browInnerUp",
    "browOuterUpLeft",
    "browOuterUpRight",
    "cheekPuff",
    "cheekSquintLeft",
    "cheekSquintRight",
    "eyeBlinkLeft",
    "eyeBlinkRight",
    "eyeLookDownLeft",
    "eyeLookDownRight",
    "eyeLookInLeft",
    "eyeLookInRight",
    "eyeLookOutLeft",
    "eyeLookOutRight",
    "eyeLookUpLeft",
    "eyeLookUpRight",
    "eyeSquintLeft",
    "eyeSquintRight",
    "eyeWideLeft",
    "eyeWideRight",
    "jawForward",
    "jawLeft",
    "jawOpen",
    "jawRight",
    "mouthClose",
    "mouthDimpleLeft",
    "mouthDimpleRight",
    "mouthFrownLeft",
    "mouthFrownRight",
    "mouthFunnel",
    "mouthLeft",
    "mouthLowerDownLeft",
    "mouthLowerDownRight",
    "mouthPressLeft",
    "mouthPressRight",
    "mouthPucker",
    "mouthRight",
    "mouthRollLower",
    "mouthRollUpper",
    "mouthShrugLower",
    "mouthShrugUpper",
    "mouthSmileLeft",
    "mouthSmileRight",
    "mouthStretchLeft",
    "mouthStretchRight",
    "mouthUpperUpLeft",
    "mouthUpperUpRight",
    "noseSneerLeft",
    "noseSneerRight",
    "tongueOut",
    "pose_pitch",
    "pose_yaw",
    "pose_roll",
    "trans_x",
    "trans_y",
    "trans_z",
]

FPS = 30


def _augment_to_58(full_params, audio, fps: int):
    """52 维时补 pose(3) + trans(3) 到 58 维。"""
    import numpy as np
    from scipy.signal import savgol_filter

    num_frames = full_params.shape[0]
    energy = np.zeros(num_frames)
    samples_per_frame = 16000 // int(fps)
    for i in range(num_frames):
        start, end = i * samples_per_frame, min((i + 1) * samples_per_frame, len(audio))
        if start < len(audio):
            chunk = audio[start:end]
            if len(chunk):
                energy[i] = np.sqrt(np.mean(chunk**2))
    if energy.max() > 0:
        energy = energy / energy.max()
    energy = np.convolve(energy, np.ones(5) / 5, mode="same")

    t = np.arange(num_frames) / fps
    pitch = 0.04 * np.sin(2 * np.pi * 0.2 * t) + 0.15 * energy
    yaw = 0.03 * np.cos(2 * np.pi * 0.1 * t) + 0.10 * energy * np.sin(2 * np.pi * 0.3 * t)
    roll = 0.02 * np.sin(2 * np.pi * 0.15 * t) + 0.05 * energy * np.cos(2 * np.pi * 0.2 * t)

    window = min(31, num_frames if num_frames % 2 else num_frames - 1)
    if window > 5:
        pitch = savgol_filter(pitch, window, 3)
        yaw = savgol_filter(yaw, window, 3)
        roll = savgol_filter(roll, window, 3)

    pose = np.stack([pitch, yaw, roll], axis=1)
    trans_x = 0.005 * np.sin(2 * np.pi * 0.1 * t)
    trans_y = 0.01 * energy + 0.005 * np.cos(2 * np.pi * 0.2 * t)
    trans_z = 0.005 * np.sin(2 * np.pi * 0.05 * t)
    if window > 5:
        trans_x = savgol_filter(trans_x, window, 3)
        trans_y = savgol_filter(trans_y, window, 3)
        trans_z = savgol_filter(trans_z, window, 3)
    trans = np.stack([trans_x, trans_y, trans_z], axis=1)

    return np.concatenate([full_params, pose, trans], axis=1)


def run(audio_path: str) -> dict:
    import librosa
    import numpy as np

    if os.environ.get("FORCE_CPU") == "1":
        os.environ["CUDA_VISIBLE_DEVICES"] = ""

    sys.path.insert(0, str(LAM_DIR))
    os.chdir(LAM_DIR)

    from engines.defaults import default_argument_parser, default_config_parser, default_setup
    from engines.infer import INFER

    args = default_argument_parser().parse_args([])
    args.config_file = str(LAM_DIR / "configs" / "lam_audio2exp_config_streaming.py")
    # LAM 默认把配置快照/推理日志写到 cwd/exp/audio2exp；容器里模型目录是只读挂载，
    # 因此把 save_path 重定向到可写临时目录（权重路径解析不依赖 save_path）。
    args.options = {"save_path": tempfile.mkdtemp(prefix="lam_run_")}
    cfg = default_setup(default_config_parser(args.config_file, args.options))

    infer = INFER.build(dict(type=cfg.infer.type, cfg=cfg))
    infer.model.eval()

    audio, sr = librosa.load(audio_path, sr=16000)
    gap = 16000
    context = None
    all_exp = []
    for i in range(audio.shape[0] // gap + 1):
        seg = audio[i * gap : (i + 1) * gap]
        output, context = infer.infer_streaming_audio(seg, sr, context)
        all_exp.append(output["expression"])

    full_params = np.concatenate(all_exp, axis=0)
    num_frames = full_params.shape[0]
    full_58 = _augment_to_58(full_params, audio, FPS) if full_params.shape[1] == 52 else full_params

    frames = []
    for idx in range(num_frames):
        params = full_58[idx].tolist()
        frames.append(
            {
                "weights": params[:52],
                "pose": params[52:55],
                "trans": params[55:58],
                "full_58": params,
                "time": idx / FPS,
                "blendShapes": dict(zip(FDM_58_NAMES[:52], params[:52], strict=False)),
            }
        )

    return {
        "success": True,
        "animation_data": {
            "names": FDM_58_NAMES,
            "metadata": {
                "fps": FPS,
                "frame_count": num_frames,
                "dimension": full_58.shape[1],
                "blendshape_names": FDM_58_NAMES,
                "duration": num_frames / FPS,
            },
            "frames": frames,
        },
        "audio_info": {
            "sample_rate": sr,
            "duration": len(audio) / sr,
            "frame_count": num_frames,
        },
    }


def main() -> int:
    if len(sys.argv) < 2:
        print("usage: lam_infer.py <audio_path>", file=sys.stderr)
        return 2
    try:
        result = run(sys.argv[1])
    except Exception as exc:
        print(f"INFERENCE_ERROR: {exc}", file=sys.stderr)
        return 1
    print("INFERENCE_COMPLETE")
    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
