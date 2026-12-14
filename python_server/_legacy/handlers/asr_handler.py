"""ASR 语音识别处理器 - 处理语音识别相关 API 请求
增强版本：
- 同时支持 FormData 和 JSON 格式
- 更好的错误处理
- 更完善的临时文件清理
"""
import json
import base64
import tempfile
import os
import cgi
from typing import Dict, Any, Optional
from http.server import BaseHTTPRequestHandler
from pathlib import Path

from core.utils.logger import logger

try:
    from faster_whisper import WhisperModel
except ImportError:
    logger.warning("faster-whisper not installed, ASR functionality will be disabled")
    WhisperModel = None


class ASRHandler:
    """ASR 语音识别 API 处理器"""

    # 静态共享模型实例 - 确保所有处理器共享同一个模型
    _model_instance = None
    _model_loaded = False

    def __init__(self):
        self.model = None

    def _ensure_model_loaded(self):
        """立即加载模型 - 启动时就加载完成，共享模型实例"""
        # 如果已有加载好的模型，直接使用
        if ASRHandler._model_instance is not None:
            self.model = ASRHandler._model_instance
            return True
            
        # 如果已经尝试加载过但失败了，不要再重试
        if ASRHandler._model_loaded:
            return self.model is not None

        try:
            if WhisperModel:
                model_path = Path(__file__).parent.parent / "models" / "ASR" / "models" / "large-v3"
                if model_path.exists():
                    logger.info("正在加载 ASR Whisper 模型...")
                    
                    # 正确的 GPU 检测逻辑
                    import torch
                    use_cuda = torch.cuda.is_available()
                    
                    if use_cuda:
                        gpu_name = torch.cuda.get_device_name(0)
                        gpu_memory = torch.cuda.get_device_properties(0).total_memory / (1024**3)
                        logger.info(f"检测到 GPU: {gpu_name} ({gpu_memory:.1f} GB)")
                        device = "cuda"
                        compute_type = "float16"
                    else:
                        logger.warning("未检测到 CUDA/GPU，将使用 CPU (性能会较差)")
                        device = "cpu"
                        compute_type = "int8"
                    
                    logger.info(f"ASR 模型将使用设备: {device}, 计算类型: {compute_type}")
                    
                    # 加载模型
                    self.model = WhisperModel(
                        model_size_or_path=str(model_path),
                        device=device,
                        compute_type=compute_type,
                        num_workers=1,
                        cpu_threads=4
                    )
                    # 保存到静态实例中，供所有处理器共享
                    ASRHandler._model_instance = self.model
                    ASRHandler._model_loaded = True
                    logger.info("✓ ASR Whisper 模型加载成功")
                    return True
                else:
                    logger.error(f"ASR model path not found: {model_path}")
                    return False
            logger.warning("WhisperModel not available")
            return False
        except Exception as e:
            logger.error(f"Failed to load ASR model: {e}")
            import traceback
            logger.debug(traceback.format_exc())
            ASRHandler._model_loaded = True  # 标记为已尝试加载
            return False

    def _send_json_response(self, handler: BaseHTTPRequestHandler,
                           data: Dict[str, Any], status_code: int = 200):
        """发送 JSON 响应"""
        response = json.dumps(data, ensure_ascii=False).encode('utf-8')
        handler.send_response(status_code)
        handler.send_header('Content-Type', 'application/json; charset=utf-8')
        handler.send_header('Content-Length', str(len(response)))
        handler.send_header('Access-Control-Allow-Origin', '*')
        handler.end_headers()
        handler.wfile.write(response)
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

    def _parse_form_data(self, handler: BaseHTTPRequestHandler) -> Optional[Dict]:
        """解析 FormData 请求体（用于文件上传）"""
        try:
            content_type = handler.headers.get('Content-Type', '')
            if 'multipart/form-data' in content_type:
                # 使用 cgi 解析 multipart 表单
                fs = cgi.FieldStorage(
                    fp=handler.rfile,
                    headers=handler.headers,
                    environ={
                        'REQUEST_METHOD': 'POST',
                        'CONTENT_TYPE': handler.headers.get('Content-Type')
                    },
                    keep_blank_values=True
                )
                result = {}
                for key in fs.keys():
                    value = fs[key]
                    if hasattr(value, 'filename') and value.filename:
                        # 文件上传
                        result[key] = {
                            'data': value.value,
                            'filename': value.filename,
                            'is_file': True
                        }
                    else:
                        # 普通字段
                        result[key] = value.value
                return result
            return None
        except Exception as e:
            logger.error(f"Failed to parse FormData: {e}")
            return None

    def handle_health(self, handler: BaseHTTPRequestHandler) -> int:
        """健康检查"""
        return self._send_json_response(handler, {
            'success': True,
            'model_loaded': self.model is not None,
            'service': 'ASR Service'
        })

    def handle_transcribe(self, handler: BaseHTTPRequestHandler) -> int:
        """处理语音识别请求（同时支持 FormData 和 JSON）"""
        logger.info("收到 ASR 语音识别请求")

        if not self._ensure_model_loaded():
            return self._send_error(handler, "ASR 模型加载失败")

        temp_file_path = None
        try:
            # 尝试解析为 FormData
            form_data = self._parse_form_data(handler)
            audio_data_bytes = None
            filename = 'audio.wav'

            if form_data:
                # 解析 FormData 格式
                if 'audio' in form_data:
                    audio_field = form_data['audio']
                    if isinstance(audio_field, dict) and audio_field.get('is_file'):
                        # 文件上传
                        audio_data_bytes = audio_field['data']
                        filename = audio_field.get('filename', 'audio.wav')
                    else:
                        # Base64 编码
                        audio_str = str(audio_field) if audio_field else ''
                        try:
                            audio_data_bytes = base64.b64decode(audio_str)
                        except:
                            audio_data_bytes = audio_str.encode('utf-8') if audio_str else None
                else:
                    return self._send_error(handler, "缺少 audio 字段")
            else:
                # 解析 JSON 格式
                data = self._parse_json_body(handler)
                if not data:
                    return self._send_error(handler, "无效的请求体")

                audio_data_str = data.get('audio')
                if not audio_data_str:
                    return self._send_error(handler, "缺少 audio 字段")

                try:
                    audio_data_bytes = base64.b64decode(audio_data_str)
                except Exception:
                    return self._send_error(handler, "无效的 base64 编码")

            if not audio_data_bytes:
                return self._send_error(handler, "无效的音频数据")
            
            logger.info(f"接收到音频数据: {len(audio_data_bytes)} 字节")

            # 保存为临时文件 - 根据输入格式确定后缀
            suffix = '.webm' if filename.endswith('.webm') else '.wav'
            with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as f:
                f.write(audio_data_bytes)
                temp_file_path = f.name
                logger.info(f"音频已保存为临时文件: {temp_file_path}")

            # 执行语音识别 - 使用更好的参数设置
            try:
                segments, info = self.model.transcribe(
                    temp_file_path,
                    beam_size=3,  # 平衡速度和准确率
                    language='zh',  # 指定中文语言，提高识别准确率
                    vad_filter=True,  # 添加语音活动检测
                    vad_parameters=dict(
                        min_silence_duration_ms=300,
                        min_speech_duration_ms=200
                    )
                )

                # 构建识别结果
                text = " ".join([segment.text for segment in segments])
                
                logger.info(f"检测到语言: {info.language if info else 'unknown'}")
                logger.info(f"语音识别完成: {len(text)} 字符, 内容: '{text}'")

            except Exception as e:
                logger.warning(f"首次识别失败: {e}, 尝试不指定语言重新识别")
                segments, info = self.model.transcribe(
                    temp_file_path,
                    beam_size=3,
                    vad_filter=True,
                    vad_parameters=dict(min_silence_duration_ms=300)
                )
                text = " ".join([segment.text for segment in segments])
                logger.info(f"重新识别完成: {len(text)} 字符, 内容: '{text}'")

            return self._send_json_response(handler, {
                'success': True,
                'text': text,
                'language': info.language if info else None,
                'language_probability': info.language_probability if info else None
            })

        except Exception as e:
            logger.error(f"ASR transcription failed: {e}")
            import traceback
            logger.debug(traceback.format_exc())
            return self._send_error(handler, f"识别失败: {str(e)}", 500)
        finally:
            # 确保清理临时文件
            if temp_file_path and os.path.exists(temp_file_path):
                try:
                    os.unlink(temp_file_path)
                    logger.debug(f"临时文件已清理: {temp_file_path}")
                except Exception as cleanup_error:
                    logger.warning(f"清理临时文件失败: {cleanup_error}")
