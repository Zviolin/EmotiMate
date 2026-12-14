"""ASR 实时流式语音识别处理器
功能：
- 支持实时音频流识别
- 每个音频块独立识别，结果累积到缓冲区
- 每 2 秒返回一次累积的识别结果
- 支持追加模式（不清除之前的识别结果）
- 修复：添加会话超时自动清理，防止内存泄漏
"""
import json
import base64
import tempfile
import os
import asyncio
import time
from typing import Dict, Any, Optional, List
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from collections import deque
import uuid
import threading

from core.utils.logger import logger

try:
    from faster_whisper import WhisperModel
except ImportError:
    logger.warning("faster-whisper not installed, ASR functionality will be disabled")
    WhisperModel = None


# 会话最大数量限制，防止内存泄漏
MAX_CONCURRENT_SESSIONS = 100
# 会话超时时间（秒），超过此时间未活动的会话自动清理
SESSION_TIMEOUT_SECONDS = 3600


class StreamingASRHandler:
    """实时流式 ASR 处理器"""

    _model_instance = None
    _model_loaded = False
    _audio_buffer: Dict[str, List[bytes]] = {}
    _recognition_buffer: Dict[str, List[str]] = {}  # 识别结果缓冲区
    _session_start_time: Dict[str, float] = {}  # 会话开始时间
    _session_chunks_count: Dict[str, int] = {}  # 每个会话已接收的块数
    _session_last_activity: Dict[str, float] = {}  # 会话最后活动时间
    _cleanup_lock = threading.Lock()  # 清理操作锁

    def __init__(self):
        self.model = None
        self.asr_interval_ms = 5000  # 默认 5000ms（从配置文件读取）
        self.chunks_to_accumulate = 1  # 默认累积 1 个块就返回

    def _cleanup_stale_sessions(self):
        """清理超时会话，防止内存泄漏"""
        current_time = time.time()
        stale_sessions = []

        for session_id in list(self._audio_buffer.keys()):
            last_activity = self._session_last_activity.get(session_id, 0)
            if current_time - last_activity > SESSION_TIMEOUT_SECONDS:
                stale_sessions.append(session_id)

        for session_id in stale_sessions:
            self._clear_session(session_id)
            logger.warning(f"[清理] 超时会话已自动清理: {session_id}")

        if stale_sessions:
            logger.info(f"[清理] 本次清理了 {len(stale_sessions)} 个超时会话")

    def _clear_session(self, session_id: str):
        """清理指定会话的所有数据"""
        self._audio_buffer.pop(session_id, None)
        self._recognition_buffer.pop(session_id, None)
        self._session_start_time.pop(session_id, None)
        self._session_chunks_count.pop(session_id, None)
        self._session_last_activity.pop(session_id, None)

    def _ensure_session_capacity(self):
        """确保会话数量不超过限制"""
        if len(self._audio_buffer) >= MAX_CONCURRENT_SESSIONS:
            oldest_session = None
            oldest_time = float('inf')
            for session_id, start_time in self._session_start_time.items():
                if start_time < oldest_time:
                    oldest_time = start_time
                    oldest_session = session_id

            if oldest_session:
                self._clear_session(oldest_session)
                logger.warning(f"[清理] 会话数量超限，清理最旧的会话: {oldest_session}")

    def _ensure_model_loaded(self):
        """延迟加载模型（优先复用 ASRHandler 的模型实例）"""
        logger.info(f"[模型检查] 开始检查模型加载状态")
        logger.info(f"  StreamingASRHandler._model_instance={StreamingASRHandler._model_instance}")
        logger.info(f"  StreamingASRHandler._model_loaded={StreamingASRHandler._model_loaded}")
        logger.info(f"  self.model={self.model}")
        
        # 优先检查是否已有模型实例
        if StreamingASRHandler._model_instance is not None:
            self.model = StreamingASRHandler._model_instance
            logger.info(f"[模型检查] 使用 StreamingASRHandler 已加载的模型实例")
            return True
        
        # 尝试从 ASRHandler 复用模型实例
        try:
            from handlers.asr_handler import ASRHandler
            if ASRHandler._model_instance is not None:
                logger.info(f"[模型检查] 从 ASRHandler 复用模型实例")
                StreamingASRHandler._model_instance = ASRHandler._model_instance
                self.model = ASRHandler._model_instance
                StreamingASRHandler._model_loaded = True
                return True
        except Exception as e:
            logger.warning(f"[模型检查] 无法从 ASRHandler 复用模型：{e}")
        
        # 如果模型已标记为已加载，检查 self.model
        if StreamingASRHandler._model_loaded:
            result = self.model is not None
            logger.info(f"[模型检查] 模型已加载标记为 True, self.model={self.model}, 返回{result}")
            return result
        
        # 需要自己加载模型
        logger.info(f"[模型检查] 开始加载模型，WhisperModel={WhisperModel}")
        try:
            if WhisperModel:
                model_path = Path(__file__).parent.parent / "models" / "ASR" / "models" / "large-v3"
                logger.info(f"[模型检查] 模型路径：{model_path}, 存在={model_path.exists()}")
                
                if model_path.exists():
                    logger.info("正在加载流式 ASR Whisper 模型...")
                    
                    # 正确的 GPU 检测逻辑
                    import torch
                    use_cuda = torch.cuda.is_available()
                    logger.info(f"[模型检查] CUDA 可用={use_cuda}")
                    
                    if use_cuda:
                        gpu_name = torch.cuda.get_device_name(0)
                        logger.info(f"检测到 GPU: {gpu_name}")
                        device = "cuda"
                        compute_type = "float16"
                    else:
                        logger.warning("未检测到 CUDA/GPU，将使用 CPU")
                        device = "cpu"
                        compute_type = "int8"
                    
                    logger.info(f"[模型加载] 开始实例化 WhisperModel, device={device}, compute_type={compute_type}")
                    self.model = WhisperModel(
                        model_size_or_path=str(model_path),
                        device=device,
                        compute_type=compute_type,
                        num_workers=1,
                        cpu_threads=4
                    )
                    logger.info(f"[模型加载] 模型实例创建成功：{self.model}")
                    StreamingASRHandler._model_instance = self.model
                    StreamingASRHandler._model_loaded = True
                    logger.info("✓ 流式 ASR 模型加载成功")
                    return True
                else:
                    logger.error(f"ASR model path not found: {model_path}")
                    return False
            else:
                logger.error("WhisperModel 为 None，可能 faster-whisper 未安装")
                return False
        except Exception as e:
            logger.error(f"Failed to load ASR model: {e}", exc_info=True)
            StreamingASRHandler._model_loaded = True  # 防止重复尝试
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

    def handle_stream_start(self, handler: BaseHTTPRequestHandler) -> int:
        """开始一个新的流式识别会话"""
        try:
            # 先清理超时会话
            self._cleanup_stale_sessions()

            # 检查会话容量
            self._ensure_session_capacity()

            content_length = int(handler.headers.get('Content-Length', '0'))
            body = handler.rfile.read(content_length)
            data = json.loads(body.decode('utf-8'))

            session_id = data.get('session_id') or str(uuid.uuid4())

            # 从配置文件读取 ASR 参数
            try:
                config_file = Path(__file__).parent.parent / "config" / "vision_config.json"
                if config_file.exists():
                    with open(config_file, 'r', encoding='utf-8') as f:
                        config = json.load(f)
                        asr_config = config.get('configs', {}).get('default', {}).get('asr', {})
                        self.asr_interval_ms = asr_config.get('interval_ms', 5000)
                        self.chunks_to_accumulate = asr_config.get('chunks_to_accumulate', 1)
                        logger.info(f"[配置] 从 vision_config.json 读取 ASR 间隔：{self.asr_interval_ms}ms, 累积块数：{self.chunks_to_accumulate}")
            except Exception as e:
                logger.warning(f"[配置] 读取配置文件失败：{e}，使用默认值")

            StreamingASRHandler._audio_buffer[session_id] = []
            StreamingASRHandler._recognition_buffer[session_id] = []
            StreamingASRHandler._session_start_time[session_id] = time.time()
            StreamingASRHandler._session_chunks_count[session_id] = 0
            StreamingASRHandler._session_last_activity[session_id] = time.time()

            logger.info(f"开始流式 ASR 会话：{session_id}, ASR 间隔：{self.asr_interval_ms}ms, 累积块数：{self.chunks_to_accumulate}")
            return self._send_json_response(handler, {
                'success': True,
                'session_id': session_id,
                'message': '流式识别会话已创建',
                'asr_interval_ms': self.asr_interval_ms,
                'chunks_to_accumulate': self.chunks_to_accumulate
            })
        except Exception as e:
            logger.error(f"开始流式会话失败：{e}")
            return self._send_error(handler, str(e))

    def handle_stream_audio(self, handler: BaseHTTPRequestHandler) -> int:
        """接收音频块并实时识别 - 每块独立识别，结果累积，每 N 个块返回一次"""
        try:
            content_length = int(handler.headers.get('Content-Length', '0'))
            body = handler.rfile.read(content_length)
            data = json.loads(body.decode('utf-8'))

            session_id = data.get('session_id')
            audio_base64 = data.get('audio')
            is_final = data.get('is_final', False)

            if not session_id or not audio_base64:
                return self._send_error(handler, "缺少 session_id 或 audio")

            # 更新会话活动时间
            if session_id in StreamingASRHandler._session_last_activity:
                StreamingASRHandler._session_last_activity[session_id] = time.time()

            # 解码音频数据
            try:
                audio_bytes = base64.b64decode(audio_base64)
            except Exception:
                return self._send_error(handler, "无效的 base64 编码")

            logger.info(f"收到音频块，session: {session_id}, 大小：{len(audio_bytes)} bytes, is_final: {is_final}")

            # 确保模型已加载
            if not self._ensure_model_loaded():
                logger.error("ASR 模型未加载，识别失败")
                return self._send_error(handler, "ASR 模型未加载", 500)
            
            # 使用类变量中的模型实例
            model_to_use = StreamingASRHandler._model_instance
            if model_to_use is None:
                logger.error("模型实例为 None，无法识别")
                return self._send_error(handler, "模型实例未初始化", 500)

            temp_file_path = None
            try:
                # 性能优化：使用 delete=True 让系统自动清理临时文件
                # 检测音频格式
                suffix = '.mp3' if audio_bytes[:3] == b'\xff\xfb' or audio_bytes[:2] == b'\xff\xfa' else '.wav'
                
                with tempfile.NamedTemporaryFile(suffix=suffix, delete=True) as f:
                    f.write(audio_bytes)
                    temp_file_path = f.name
                    # delete=True 时，with 语句结束后文件会自动删除

                    # 执行识别 - 当前音频块独立识别
                    segments, info = model_to_use.transcribe(
                        temp_file_path,
                        beam_size=1,  # 降低 beam_size 提高速度
                        language='zh',
                        vad_filter=True,
                        vad_parameters=dict(
                            min_silence_duration_ms=100,  # 降低阈值适应短音频
                            min_speech_duration_ms=100
                        ),
                        condition_on_previous_text=False,  # 减少重复
                        compression_ratio_threshold=2.5  # 过滤低质量结果
                    )

                text = " ".join([segment.text for segment in segments])
                text = text.strip()

                logger.info(f"音频块识别完成：'{text}'")

                # 【关键修改】识别结果累积到缓冲区
                if text:  # 只有非空结果才累积
                    StreamingASRHandler._recognition_buffer[session_id].append(text)
                    logger.info(f"识别结果已累积，当前缓冲区：{StreamingASRHandler._recognition_buffer[session_id]}")

                # 增加块数计数
                StreamingASRHandler._session_chunks_count[session_id] += 1
                current_chunks_count = StreamingASRHandler._session_chunks_count[session_id]

                # 检查是否达到累积块数
                should_return = current_chunks_count >= self.chunks_to_accumulate

                logger.info(f"块数检查：已接收 {current_chunks_count}/{self.chunks_to_accumulate} 块，应返回：{should_return}")

                # 如果达到累积块数或是最终块，返回累积结果
                if should_return or is_final:
                    # 获取累积的所有识别结果
                    accumulated_text = " ".join(StreamingASRHandler._recognition_buffer[session_id])
                    
                    logger.info(f"返回累积结果：'{accumulated_text}' (累积了 {len(StreamingASRHandler._recognition_buffer[session_id])} 块)")

                    # 清空缓冲区，重置块数计数
                    StreamingASRHandler._recognition_buffer[session_id] = []
                    StreamingASRHandler._session_chunks_count[session_id] = 0

                    response_data = {
                        'success': True,
                        'status': 'accumulated_result',
                        'session_id': session_id,
                        'accumulated_text': accumulated_text,  # 累积的识别结果
                        'is_final': is_final,
                        'chunks_count': len(StreamingASRHandler._recognition_buffer.get(session_id, [])),
                        'language': info.language if info else None,
                        'language_probability': info.language_probability if info else None
                    }

                    if is_final:
                        response_data['status'] = 'completed'
                        # 清理会话
                        if session_id in StreamingASRHandler._audio_buffer:
                            del StreamingASRHandler._audio_buffer[session_id]
                        if session_id in StreamingASRHandler._recognition_buffer:
                            del StreamingASRHandler._recognition_buffer[session_id]
                        if session_id in StreamingASRHandler._session_start_time:
                            del StreamingASRHandler._session_start_time[session_id]
                        if session_id in StreamingASRHandler._session_chunks_count:
                            del StreamingASRHandler._session_chunks_count[session_id]

                    return self._send_json_response(handler, response_data)
                else:
                    # 还没到返回块数，返回缓冲状态
                    return self._send_json_response(handler, {
                        'success': True,
                        'status': 'buffering',
                        'session_id': session_id,
                        'message': f'识别结果已累积，还需 {self.chunks_to_accumulate - current_chunks_count} 个块后返回',
                        'chunks_buffered': len(StreamingASRHandler._recognition_buffer[session_id]),
                        'chunks_current': current_chunks_count,
                        'chunks_target': self.chunks_to_accumulate
                    })

            finally:
                # delete=True 时文件会自动删除，无需手动清理
                pass

        except Exception as e:
            logger.error(f"流式识别失败：{e}")
            import traceback
            logger.debug(traceback.format_exc())
            return self._send_error(handler, f"识别失败：{str(e)}", 500)

    def handle_stream_end(self, handler: BaseHTTPRequestHandler) -> int:
        """结束流式识别会话"""
        try:
            content_length = int(handler.headers.get('Content-Length', '0'))
            body = handler.rfile.read(content_length)
            data = json.loads(body.decode('utf-8'))

            session_id = data.get('session_id')

            # 清理所有会话数据
            if session_id:
                if session_id in StreamingASRHandler._audio_buffer:
                    del StreamingASRHandler._audio_buffer[session_id]
                if session_id in StreamingASRHandler._recognition_buffer:
                    del StreamingASRHandler._recognition_buffer[session_id]
                if session_id in StreamingASRHandler._session_start_time:
                    del StreamingASRHandler._session_start_time[session_id]
                if session_id in StreamingASRHandler._session_chunks_count:
                    del StreamingASRHandler._session_chunks_count[session_id]
                logger.info(f"结束流式 ASR 会话：{session_id}")

            return self._send_json_response(handler, {
                'success': True,
                'message': '会话已结束'
            })
        except Exception as e:
            logger.error(f"结束会话失败：{e}")
            return self._send_error(handler, str(e))

    def handle_simple_transcribe(self, handler: BaseHTTPRequestHandler) -> int:
        """简单的语音识别（用于测试）"""
        logger.info("收到简单语音识别请求")

        if not self._ensure_model_loaded():
            return self._send_error(handler, "ASR 模型加载失败")

        temp_file_path = None
        try:
            content_length = int(handler.headers.get('Content-Length', '0'))
            body = handler.rfile.read(content_length)
            data = json.loads(body.decode('utf-8'))

            audio_base64 = data.get('audio')
            if not audio_base64:
                return self._send_error(handler, "缺少 audio 字段")

            try:
                audio_data_bytes = base64.b64decode(audio_base64)
            except Exception:
                return self._send_error(handler, "无效的 base64 编码")

            logger.info(f"接收到音频数据：{len(audio_data_bytes)} 字节")

            # 保存为临时文件
            suffix = '.webm' if len(audio_data_bytes) > 100000 else '.wav'
            with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as f:
                f.write(audio_data_bytes)
                temp_file_path = f.name
                logger.info(f"音频已保存为临时文件：{temp_file_path}")

            # 执行识别
            try:
                segments, info = self.model.transcribe(
                    temp_file_path,
                    beam_size=3,
                    language='zh',
                    vad_filter=True,
                    vad_parameters=dict(
                        min_silence_duration_ms=300,
                        min_speech_duration_ms=200
                    )
                )

                text = " ".join([segment.text for segment in segments])

                logger.info(f"检测到语言：{info.language if info else 'unknown'}")
                logger.info(f"语音识别完成：{len(text)} 字符，内容：'{text}'")

            except Exception as e:
                logger.warning(f"首次识别失败：{e}, 尝试不指定语言重新识别")
                segments, info = self.model.transcribe(
                    temp_file_path,
                    beam_size=3,
                    vad_filter=True,
                    vad_parameters=dict(min_silence_duration_ms=300)
                )
                text = " ".join([segment.text for segment in segments])
                logger.info(f"重新识别完成：{len(text)} 字符，内容：'{text}'")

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
            return self._send_error(handler, f"识别失败：{str(e)}", 500)
        finally:
            if temp_file_path and os.path.exists(temp_file_path):
                try:
                    os.unlink(temp_file_path)
                    logger.debug(f"临时文件已清理：{temp_file_path}")
                except Exception as cleanup_error:
                    logger.warning(f"清理临时文件失败：{cleanup_error}")


# 创建全局实例
streaming_asr_handler = StreamingASRHandler()
