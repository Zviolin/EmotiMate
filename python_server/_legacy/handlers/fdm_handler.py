"""FDM 音频到表情处理器 - 使用 LAM Audio2Expression 模型
优化版本：主进程推理，速度更快
"""
import os
import sys
import json
import base64
import tempfile
import uuid
import numpy as np
import librosa
from typing import Dict, Any, Optional
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from scipy.signal import savgol_filter

from core.utils.logger import logger

LAM_DIR = Path(__file__).parent.parent / "models" / "FDM" / "LAM_Audio2Expression-main"
sys.path.insert(0, str(LAM_DIR))


class FDMHandler:
    """FDM 音频到表情 API 处理器 - 主进程推理优化版"""

    _instance = None
    _model_loaded = False
    _infer = None
    _context = None

    def __new__(cls):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
        return cls._instance

    def __init__(self):
        self.config_path = LAM_DIR / "configs" / "lam_audio2exp_config_streaming.py"
        self.model_path = LAM_DIR / "engines"

    def _ensure_model_loaded(self) -> bool:
        """确保模型已加载到主进程"""
        if FDMHandler._infer is not None:
            return True

        if FDMHandler._model_loaded:
            return FDMHandler._infer is not None

        try:
            logger.info("主进程加载 LAM 模型...")

            from engines.defaults import default_argument_parser, default_config_parser, default_setup
            from engines.infer import INFER

            args = default_argument_parser().parse_args([])
            args.config_file = str(self.config_path)
            # 使用相对于 app.py 的路径：models/FDM/LAM_Audio2Expression-main/exp/audio2exp
            args.options = {"save_path": "models/FDM/LAM_Audio2Expression-main/exp/audio2exp"}

            cfg = default_config_parser(args.config_file, args.options)
            # 使用相对于 app.py 的路径
            cfg.save_path = "models/FDM/LAM_Audio2Expression-main/exp/audio2exp"
            os.makedirs(os.path.join(cfg.save_path, "model"), exist_ok=True)
            cfg.dump(os.path.join(cfg.save_path, "config.py"))
            cfg = default_setup(cfg)

            FDMHandler._infer = INFER.build(dict(type=cfg.infer.type, cfg=cfg))
            FDMHandler._infer.model.eval()
            FDMHandler._model_loaded = True
            FDMHandler._context = None

            logger.info("主进程 LAM 模型加载成功")
            return True

        except Exception as e:
            logger.error(f"主进程加载 LAM 模型失败: {e}")
            import traceback
            traceback.print_exc()
            FDMHandler._model_loaded = True
            return False

    def _run_inference_in_mainprocess(self, audio_path: str) -> Optional[Dict[str, Any]]:
        """在主进程中运行 LAM 推理"""
        if not self._ensure_model_loaded():
            return None

        try:
            logger.info("主进程运行 LAM 推理...")

            audio, sr = librosa.load(audio_path, sr=16000)
            gap = 16000
            input_num = audio.shape[0] // gap + 1

            all_exp = []
            context = FDMHandler._context

            for i in range(input_num):
                seg = audio[i * gap:(i + 1) * gap]
                output, context = FDMHandler._infer.infer_streaming_audio(seg, sr, context)
                all_exp.append(output["expression"])

            FDMHandler._context = context
            full_params = np.concatenate(all_exp, axis=0)

            FPS = 30
            fps = FPS
            num_frames = full_params.shape[0]
            num_dims = full_params.shape[1]

            FDM_58_NAMES = [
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
                "tongueOut", "pose_pitch", "pose_yaw", "pose_roll",
                "trans_x", "trans_y", "trans_z"
            ]

            if num_dims == 52:
                energy = np.zeros(num_frames)
                samples_per_frame = 16000 // int(fps)
                for i in range(num_frames):
                    start_sample = i * samples_per_frame
                    end_sample = min((i + 1) * samples_per_frame, len(audio))
                    if start_sample < len(audio):
                        chunk = audio[start_sample:end_sample]
                        if len(chunk) > 0:
                            energy[i] = np.sqrt(np.mean(chunk ** 2))

                if energy.max() > 0:
                    energy = energy / energy.max()
                energy = np.convolve(energy, np.ones(5) / 5, mode="same")

                t = np.arange(num_frames) / fps
                pitch = 0.04 * np.sin(2 * np.pi * 0.2 * t) + 0.15 * energy
                yaw = 0.03 * np.cos(2 * np.pi * 0.1 * t) + 0.10 * energy * np.sin(2 * np.pi * 0.3 * t)
                roll = 0.02 * np.sin(2 * np.pi * 0.15 * t) + 0.05 * energy * np.cos(2 * np.pi * 0.2 * t)

                window_size = min(31, num_frames if num_frames % 2 != 0 else num_frames - 1)
                if window_size > 5:
                    pitch = savgol_filter(pitch, window_size, 3)
                    yaw = savgol_filter(yaw, window_size, 3)
                    roll = savgol_filter(roll, window_size, 3)

                pose = np.stack([pitch, yaw, roll], axis=1)

                trans_x = 0.005 * np.sin(2 * np.pi * 0.1 * t)
                trans_y = 0.01 * energy + 0.005 * np.cos(2 * np.pi * 0.2 * t)
                trans_z = 0.005 * np.sin(2 * np.pi * 0.05 * t)

                if window_size > 5:
                    trans_x = savgol_filter(trans_x, window_size, 3)
                    trans_y = savgol_filter(trans_y, window_size, 3)
                    trans_z = savgol_filter(trans_z, window_size, 3)

                trans = np.stack([trans_x, trans_y, trans_z], axis=1)
                full_58 = np.concatenate([full_params, pose, trans], axis=1)
            else:
                full_58 = full_params

            animation_data = {
                "names": FDM_58_NAMES,
                "metadata": {
                    "fps": fps,
                    "frame_count": num_frames,
                    "dimension": full_58.shape[1],
                    "blendshape_names": FDM_58_NAMES,
                    "duration": num_frames / fps
                },
                "frames": []
            }

            for frame_idx in range(num_frames):
                params_list = full_58[frame_idx].tolist()
                blend_shapes = {}
                for i, name in enumerate(FDM_58_NAMES[:52]):
                    blend_shapes[name] = params_list[i] if i < 52 else 0.0

                frame_data = {
                    "weights": params_list[:52],
                    "pose": params_list[52:55],
                    "trans": params_list[55:58],
                    "full_58": params_list,
                    "time": frame_idx / fps,
                    "blendShapes": blend_shapes
                }
                animation_data["frames"].append(frame_data)

            return {
                "success": True,
                "animation_data": animation_data,
                "audio_info": {
                    "sample_rate": sr,
                    "duration": len(audio) / sr,
                    "frame_count": num_frames
                }
            }

        except Exception as e:
            logger.error(f"主进程 LAM 推理失败: {e}")
            import traceback
            traceback.print_exc()
            return None

    def _run_inference_in_subprocess(self, audio_path: str) -> Optional[Dict[str, Any]]:
        """在子进程中运行 LAM 推理（fallback）"""
        import subprocess
        import json as json_module

        lam_dir = Path(__file__).parent.parent / "models" / "FDM" / "LAM_Audio2Expression-main"
        lam_dir_str = str(lam_dir).replace("\\", "\\\\")

        script_lines = [
            'import os',
            'import sys',
            'import json',
            'import tempfile',
            'import math',
            # 不再强制禁用 GPU - 允许使用 CUDA 加速
            # 如果需要强制使用 CPU，可以设置环境变量 FORCE_CPU=1
            'import torch',
            'if os.environ.get("FORCE_CPU", "") == "1" or not torch.cuda.is_available():',
            '    os.environ["CUDA_VISIBLE_DEVICES"] = ""',
            '    print("⚠ FDM 模型将使用 CPU (性能较慢)")',
            'else:',
            '    gpu_name = torch.cuda.get_device_name(0)',
            '    print(f"✓ FDM 模型将使用 GPU: {gpu_name}")',
            'sys.path.insert(0, r"' + lam_dir_str + '")',
            'os.chdir(r"' + lam_dir_str + '")',
            '',
            'import librosa',
            'import numpy as np',
            'from scipy.signal import savgol_filter',
            'from engines.defaults import default_argument_parser, default_config_parser, default_setup',
            'from engines.infer import INFER',
            '',
            'config_path = os.path.join(r"' + lam_dir_str + '", "configs", "lam_audio2exp_config_streaming.py")',
            'args = default_argument_parser().parse_args([])',
            'args.config_file = config_path',
            'args.options = None',
            '',
            'cfg = default_config_parser(args.config_file, args.options)',
            'cfg = default_setup(cfg)',
            '',
            'infer = INFER.build(dict(type=cfg.infer.type, cfg=cfg))',
            'infer.model.eval()',
            '',
            'audio, sr = librosa.load(r"' + audio_path.replace("\\", "\\\\") + '", sr=16000)',
            '',
            'gap = 16000',
            'input_num = audio.shape[0] // gap + 1',
            '',
            'context = None',
            'all_exp = []',
            'for i in range(input_num):',
            '    seg = audio[i*gap:(i+1)*gap]',
            '    output, context = infer.infer_streaming_audio(seg, sr, context)',
            '    all_exp.append(output["expression"])',
            '',
            'full_params = np.concatenate(all_exp, axis=0)',
            '',
            'FPS = 30',
            'fps = FPS',
            'num_frames = full_params.shape[0]',
            'num_dims = full_params.shape[1]',
            '',
            'FDM_58_NAMES = [',
            '    "browDownLeft", "browDownRight", "browInnerUp", "browOuterUpLeft", "browOuterUpRight",',
            '    "cheekPuff", "cheekSquintLeft", "cheekSquintRight", "eyeBlinkLeft", "eyeBlinkRight",',
            '    "eyeLookDownLeft", "eyeLookDownRight", "eyeLookInLeft", "eyeLookInRight",',
            '    "eyeLookOutLeft", "eyeLookOutRight", "eyeLookUpLeft", "eyeLookUpRight",',
            '    "eyeSquintLeft", "eyeSquintRight", "eyeWideLeft", "eyeWideRight",',
            '    "jawForward", "jawLeft", "jawOpen", "jawRight", "mouthClose",',
            '    "mouthDimpleLeft", "mouthDimpleRight", "mouthFrownLeft", "mouthFrownRight",',
            '    "mouthFunnel", "mouthLeft", "mouthLowerDownLeft", "mouthLowerDownRight",',
            '    "mouthPressLeft", "mouthPressRight", "mouthPucker", "mouthRight",',
            '    "mouthRollLower", "mouthRollUpper", "mouthShrugLower", "mouthShrugUpper",',
            '    "mouthSmileLeft", "mouthSmileRight", "mouthStretchLeft", "mouthStretchRight",',
            '    "mouthUpperUpLeft", "mouthUpperUpRight", "noseSneerLeft", "noseSneerRight",',
            '    "tongueOut", "pose_pitch", "pose_yaw", "pose_roll",',
            '    "trans_x", "trans_y", "trans_z"',
            ']',
            '',
            'if num_dims == 52:',
            '    energy = np.zeros(num_frames)',
            '    samples_per_frame = 16000 // int(fps)',
            '    for i in range(num_frames):',
            '        start_sample = i * samples_per_frame',
            '        end_sample = min((i + 1) * samples_per_frame, len(audio))',
            '        if start_sample < len(audio):',
            '            chunk = audio[start_sample:end_sample]',
            '            if len(chunk) > 0:',
            '                energy[i] = np.sqrt(np.mean(chunk**2))',
            '    if energy.max() > 0:',
            '        energy = energy / energy.max()',
            '    energy = np.convolve(energy, np.ones(5)/5, mode="same")',
            '',
            '    t = np.arange(num_frames) / fps',
            '    pitch = 0.04 * np.sin(2 * np.pi * 0.2 * t) + 0.15 * energy',
            '    yaw = 0.03 * np.cos(2 * np.pi * 0.1 * t) + 0.10 * energy * np.sin(2 * np.pi * 0.3 * t)',
            '    roll = 0.02 * np.sin(2 * np.pi * 0.15 * t) + 0.05 * energy * np.cos(2 * np.pi * 0.2 * t)',
            '',
            '    window_size = min(31, num_frames if num_frames % 2 != 0 else num_frames - 1)',
            '    if window_size > 5:',
            '        pitch = savgol_filter(pitch, window_size, 3)',
            '        yaw = savgol_filter(yaw, window_size, 3)',
            '        roll = savgol_filter(roll, window_size, 3)',
            '',
            '    pose = np.stack([pitch, yaw, roll], axis=1)',
            '',
            '    trans_x = 0.005 * np.sin(2 * np.pi * 0.1 * t)',
            '    trans_y = 0.01 * energy + 0.005 * np.cos(2 * np.pi * 0.2 * t)',
            '    trans_z = 0.005 * np.sin(2 * np.pi * 0.05 * t)',
            '',
            '    if window_size > 5:',
            '        trans_x = savgol_filter(trans_x, window_size, 3)',
            '        trans_y = savgol_filter(trans_y, window_size, 3)',
            '        trans_z = savgol_filter(trans_z, window_size, 3)',
            '',
            '    trans = np.stack([trans_x, trans_y, trans_z], axis=1)',
            '    full_58 = np.concatenate([full_params, pose, trans], axis=1)',
            'else:',
            '    full_58 = full_params',
            '',
            'animation_data = {',
            '    "names": FDM_58_NAMES,',
            '    "metadata": {',
            '        "fps": fps,',
            '        "frame_count": num_frames,',
            '        "dimension": full_58.shape[1],',
            '        "blendshape_names": FDM_58_NAMES,',
            '        "duration": num_frames / fps',
            '    },',
            '    "frames": []',
            '}',
            '',
            'for frame_idx in range(num_frames):',
            '    params_list = full_58[frame_idx].tolist()',
            '    blend_shapes = {}',
            '    for i, name in enumerate(FDM_58_NAMES[:52]):',
            '        blend_shapes[name] = params_list[i] if i < 52 else 0.0',
            '    frame_data = {',
            '        "weights": params_list[:52],',
            '        "pose": params_list[52:55],',
            '        "trans": params_list[55:58],',
            '        "full_58": params_list,',
            '        "time": frame_idx / fps,',
            '        "blendShapes": blend_shapes',
            '    }',
            '    animation_data["frames"].append(frame_data)',
            '',
            'result = {',
            '    "success": True,',
            '    "animation_data": animation_data,',
            '    "audio_info": {',
            '        "sample_rate": sr,',
            '        "duration": len(audio) / sr,',
            '        "frame_count": num_frames',
            '    },',
            '}',
            '',
            'print("INFERENCE_COMPLETE")',
            'print(json.dumps(result))',
        ]
        script_content = "\n".join(script_lines)

        with tempfile.NamedTemporaryFile(mode='w', suffix='.py', delete=False, encoding='utf-8') as f:
            f.write(script_content)
            script_path = f.name

        try:
            logger.info("正在运行 LAM 推理 (子进程 fallback)...")
            
            # 构建环境变量 - 不再强制禁用 GPU
            import torch as torch_check
            env = os.environ.copy()
            if os.environ.get("FORCE_CPU", "") == "1" or not torch_check.cuda.is_available():
                env["CUDA_VISIBLE_DEVICES"] = ""
                logger.warning("FDM 模型将使用 CPU (FORCE_CPU=1 或无可用GPU)")
            else:
                gpu_name = torch_check.cuda.get_device_name(0)
                logger.info(f"FDM 模型将使用 GPU: {gpu_name}")
            
            result = subprocess.run(
                [sys.executable, script_path],
                capture_output=True,
                text=True,
                timeout=600,
                env=env
            )

            if result.returncode != 0:
                logger.error(f"LAM 推理失败: {result.stderr}")
                return None

            output = result.stdout
            if "INFERENCE_COMPLETE" in output:
                json_start = output.find("INFERENCE_COMPLETE") + len("INFERENCE_COMPLETE")
                json_str = output[json_start:].strip()
                return json_module.loads(json_str)
            else:
                logger.error(f"LAM 推理输出异常: {output}")
                return None

        except subprocess.TimeoutExpired:
            logger.error("LAM 推理超时")
            return None
        except Exception as e:
            logger.error(f"LAM 推理异常: {e}")
            import traceback
            traceback.print_exc()
            return None
        finally:
            if os.path.exists(script_path):
                os.unlink(script_path)

    def _send_json_response(self, handler: BaseHTTPRequestHandler,
                           data: Dict[str, Any], status_code: int = 200):
        """发送 JSON 响应"""
        response = json.dumps(data, ensure_ascii=False).encode('utf-8')
        handler.send_response(status_code)
        handler.send_header('Content-Type', 'application/json; charset=utf-8')
        handler.send_header('Content-Length', str(len(response)))
        handler.send_header('Access-Control-Allow-Origin', '*')
        handler.send_header('Connection', 'close')
        handler.end_headers()
        handler.wfile.write(response)
        handler.wfile.flush()
        return len(response)

    def _send_error(self, handler: BaseHTTPRequestHandler,
                   message: str, status_code: int = 400):
        """发送错误响应"""
        return self._send_json_response(handler, {
            'success': False,
            'error': message
        }, status_code)

    def _parse_json_body(self, handler: BaseHTTPRequestHandler) -> Optional[Dict]:
        """解析 JSON 请求体"""
        try:
            content_length_str = handler.headers.get('Content-Length', '0')
            content_length = int(content_length_str) if content_length_str else 0
            if content_length > 0:
                body = handler.rfile.read(content_length)
                return json.loads(body.decode('utf-8'))
            return None
        except Exception as e:
            logger.error(f"Failed to parse JSON body: {e}")
            return None

    def handle_audio2expression(self, handler: BaseHTTPRequestHandler) -> int:
        """处理音频到表情转换请求 - 优先使用主进程推理"""
        logger.info("收到 FDM 音频到表情转换请求 (优化版)")

        try:
            data = self._parse_json_body(handler)
            if not data:
                logger.error("FDM: _parse_json_body 返回 None")
                return self._send_error(handler, "无效的请求体")

            audio_data = data.get('audio_data')
            if not audio_data:
                logger.error("FDM: 缺少 audio_data")
                return self._send_error(handler, "缺少音频数据")

            audio_filename = data.get('audio_filename', '')
            logger.info(f"FDM: audio_data length={len(audio_data)}, audio_filename={audio_filename}")

            if isinstance(audio_data, str):
                audio_bytes = base64.b64decode(audio_data)
            elif isinstance(audio_data, bytes):
                audio_bytes = audio_data
            else:
                return self._send_error(handler, "无效的音频数据类型")

            with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f:
                f.write(audio_bytes)
                temp_audio_path = f.name

            try:
                result = None

                if FDMHandler._model_loaded and FDMHandler._infer is not None:
                    logger.info("尝试主进程推理...")
                    result = self._run_inference_in_mainprocess(temp_audio_path)

                if result is None:
                    logger.info("回退到子进程推理...")
                    result = self._run_inference_in_subprocess(temp_audio_path)

                if result is None:
                    return self._send_error(handler, "LAM 模型推理失败", 500)

                if not result.get('success', False):
                    return self._send_error(handler, result.get('error', '推理失败'), 500)

                animation_data = result.get('animation_data', {})
                audio_info = result.get('audio_info', {})

                output_dir = Path(__file__).parent.parent / "output" / "expression"
                output_dir.mkdir(parents=True, exist_ok=True)

                # 使用与音频文件相同的序号来生成 expression 文件名
                # 例如：qa_20260420_180146_0baa175c_0000.mp3 -> expr_qa_20260420_180146_0baa175c_0000.json
                if audio_filename:
                    # 从音频文件名提取基础名（去掉扩展名）
                    base_name = Path(audio_filename).stem  # 例如：qa_20260420_180146_0baa175c_0000
                    expr_filename = f"expr_{base_name}.json"
                else:
                    # 如果没有提供音频文件名，使用 UUID
                    expr_filename = f"expr_{uuid.uuid4().hex[:12]}.json"

                expr_path = output_dir / expr_filename

                with open(expr_path, 'w', encoding='utf-8') as f:
                    json.dump(animation_data, f, ensure_ascii=False, indent=2)

                logger.info(f"FDM: 推理完成，已保存到 {expr_path}")

                return self._send_json_response(handler, {
                    'success': True,
                    'message': 'FDM 音频到表情转换完成 (优化版)',
                    'frame_count': animation_data.get('metadata', {}).get('frame_count', 0),
                    'dimension': animation_data.get('metadata', {}).get('dimension', 0),
                    'audio_duration': audio_info.get('duration', 0),
                    'output_file': str(expr_path)
                })

            finally:
                if os.path.exists(temp_audio_path):
                    os.unlink(temp_audio_path)

        except Exception as e:
            logger.error(f"FDM 音频到表情转换失败: {e}")
            import traceback
            traceback.print_exc()
            return self._send_error(handler, str(e), 500)

    def handle_health(self, handler: BaseHTTPRequestHandler) -> int:
        """健康检查"""
        return self._send_json_response(handler, {
            'success': True,
            'config_exists': self.config_path.exists(),
            'model_exists': self.model_path.exists(),
            'model_loaded': FDMHandler._infer is not None,
            'service': 'FDM Service (LAM 优化版)'
        })
