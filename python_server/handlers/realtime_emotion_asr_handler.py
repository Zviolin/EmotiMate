"""Vision + ASR 实时统一处理器
功能：
- 整合视觉情感识别和语音识别
- 统一配置，检测时间同步
- 实时输出情感和语音到前端
- 修复：添加会话超时自动清理，防止内存泄漏
"""
import json
import base64
import tempfile
import os
import threading
import time
from typing import Dict, Any, Optional, List, Callable
from http.server import BaseHTTPRequestHandler
from pathlib import Path

from core.utils.logger import logger
from core.config.vision import get_vision_config_manager

try:
    from faster_whisper import WhisperModel
    WHISPER_AVAILABLE = True
except ImportError:
    logger.warning("faster-whisper not installed")
    WHISPER_AVAILABLE = False

# 情感类型定义
EMOTION_TYPES = {
    '开心': '😊',
    '中性': '😐',
    '专注': '🤔',
    '疑惑': '❓',
    '平静': '😌',
    '惊讶': '😮',
    '悲伤': '😢',
    '愤怒': '😠'
}

# 会话最大数量限制，防止内存泄漏
MAX_CONCURRENT_SESSIONS = 100
# 会话超时时间（秒）
SESSION_TIMEOUT_SECONDS = 3600
# 历史记录最大长度
MAX_HISTORY_LENGTH = 1000


class RealtimeEmotionASRHandler:
    """实时 Vision + ASR 统一处理器"""

    _instance = None
    _model_loaded = False
    _whisper_model = None

    # 会话管理
    _sessions: Dict[str, Dict] = {}
    _lock = threading.Lock()

    def __new__(cls):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
        return cls._instance

    def __init__(self):
        self.config_manager = get_vision_config_manager()
        # 启动时预加载 Whisper 模型
        if not RealtimeEmotionASRHandler._model_loaded:
            self._ensure_whisper_loaded()
            RealtimeEmotionASRHandler._model_loaded = True

        # 情感检测状态
        self._last_emotion = '中性'
        self._emotion_timestamp = 0

    def _cleanup_stale_sessions(self):
        """清理超时会话，防止内存泄漏"""
        current_time = time.time()
        stale_sessions = []

        for session_id in list(self._sessions.keys()):
            session = self._sessions.get(session_id)
            if session:
                last_activity = session.get('_last_activity_time', session.get('last_asr_time', 0))
                if current_time - last_activity > SESSION_TIMEOUT_SECONDS:
                    stale_sessions.append(session_id)

        for session_id in stale_sessions:
            self._sessions.pop(session_id, None)
            logger.warning(f"[清理] 超时会话已自动清理: {session_id}")

        if stale_sessions:
            logger.info(f"[清理] 本次清理了 {len(stale_sessions)} 个超时会话")

    def _ensure_session_capacity(self):
        """确保会话数量不超过限制"""
        if len(self._sessions) >= MAX_CONCURRENT_SESSIONS:
            oldest_session = None
            oldest_time = float('inf')
            for session_id, session in self._sessions.items():
                start_time = session.get('_last_activity_time', 0)
                if start_time < oldest_time:
                    oldest_time = start_time
                    oldest_session = session_id

            if oldest_session:
                self._sessions.pop(oldest_session, None)
                logger.warning(f"[清理] 会话数量超限，清理最旧的会话: {oldest_session}")

    def _trim_history(self, session: Dict):
        """修剪历史记录，防止无限增长"""
        if len(session.get('text_history', [])) > MAX_HISTORY_LENGTH:
            session['text_history'] = session['text_history'][-MAX_HISTORY_LENGTH:]
        if len(session.get('emotion_history', [])) > MAX_HISTORY_LENGTH:
            session['emotion_history'] = session['emotion_history'][-MAX_HISTORY_LENGTH:]

    def _ensure_whisper_loaded(self):
        """确保 Whisper 模型已加载"""
        if RealtimeEmotionASRHandler._whisper_model is not None:
            return True

        if not WHISPER_AVAILABLE:
            return False

        try:
            model_path = Path(__file__).parent.parent / "models" / "ASR" / "models" / "large-v3"
            if not model_path.exists():
                logger.error(f"Whisper 模型路径不存在: {model_path}")
                return False

            logger.info("预加载 Whisper 模型...")

            # 改进 CUDA 检测
            try:
                import torch
                cuda_available = torch.cuda.is_available()
                if cuda_available:
                    gpu_count = torch.cuda.device_count()
                    gpu_name = torch.cuda.get_device_name(0) if gpu_count > 0 else "Unknown"
                    logger.info(f"检测到 {gpu_count} 个 GPU，当前使用: {gpu_name}")
                else:
                    logger.info("未检测到 CUDA GPU，使用 CPU")
            except Exception as e:
                logger.info(f"torch.cuda 检测失败: {e}，使用 CPU")
                cuda_available = False

            device = "cuda" if cuda_available else "cpu"
            compute_type = "float16" if cuda_available else "int8"
            logger.info(f"Whisper 使用设备: {device}, compute_type: {compute_type}")

            RealtimeEmotionASRHandler._whisper_model = WhisperModel(
                model_size_or_path=str(model_path),
                device=device,
                compute_type=compute_type,
                num_workers=1,
                cpu_threads=4
            )
            logger.info("Whisper 模型加载成功")
            return True
        except Exception as e:
            logger.error(f"加载 Whisper 模型失败: {e}")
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

    def handle_start_session(self, handler: BaseHTTPRequestHandler) -> int:
        """开始实时情感+语音会话"""
        try:
            content_length = int(handler.headers.get('Content-Length', '0'))
            body = handler.rfile.read(content_length)
            data = json.loads(body.decode('utf-8'))

            session_id = data.get('session_id') or str(int(time.time() * 1000))
            config_name = data.get('config_name', 'default')

            # 获取配置
            config = self.config_manager.get_config(config_name)
            if not config:
                return self._send_error(handler, f"配置不存在: {config_name}")

            # 获取 ASR 配置
            asr_config = config.get('asr', {})
            asr_interval = asr_config.get('interval_ms', 2000)

            # 创建会话
            with self._lock:
                # 先清理超时会话
                self._cleanup_stale_sessions()
                # 检查会话容量
                self._ensure_session_capacity()

                self._sessions[session_id] = {
                    'session_id': session_id,
                    'config_name': config_name,
                    'config': config,
                    'asr_config': asr_config,
                    'asr_interval': asr_interval / 1000.0,  # 转换为秒
                    'audio_buffer': [],
                    'emotion_history': [],
                    'text_history': [],
                    'last_asr_time': 0,
                    '_last_activity_time': time.time(),
                    'active': True
                }

            logger.info(f"开始实时会话: {session_id}, ASR 间隔: {asr_interval}ms")

            return self._send_json_response(handler, {
                'success': True,
                'session_id': session_id,
                'config': {
                    'asr_interval_ms': asr_interval,
                    'skip_frames': config.get('skip_frames'),
                    'emotion_summary_interval_ms': config.get('emotion_summary', {}).get('interval_ms', 2000)
                },
                'message': '实时会话已创建'
            })

        except Exception as e:
            logger.error(f"开始会话失败: {e}")
            import traceback
            logger.debug(traceback.format_exc())
            return self._send_error(handler, str(e))

    def handle_audio_chunk(self, handler: BaseHTTPRequestHandler) -> int:
        """接收音频块并实时处理"""
        try:
            content_length = int(handler.headers.get('Content-Length', '0'))
            body = handler.rfile.read(content_length)
            data = json.loads(body.decode('utf-8'))

            session_id = data.get('session_id')
            audio_base64 = data.get('audio')
            is_final = data.get('is_final', False)

            if not session_id:
                return self._send_error(handler, "缺少 session_id")

            with self._lock:
                if session_id not in self._sessions:
                    return self._send_error(handler, f"会话不存在：{session_id}")
                session = self._sessions[session_id]

            # 更新会话活动时间
            session['_last_activity_time'] = time.time()

            # 解码音频
            try:
                audio_bytes = base64.b64decode(audio_base64)
            except Exception:
                return self._send_error(handler, "无效的 base64 编码")

            # 添加到音频缓冲区
            session['audio_buffer'].append(audio_bytes)

            # 检查是否需要执行 ASR
            current_time = time.time()
            time_since_last_asr = current_time - session['last_asr_time']

            # 如果时间到了或这是最终块，执行 ASR
            if is_final or time_since_last_asr >= session['asr_interval']:
                result = self._process_asr(session)
                session['last_asr_time'] = current_time
                # 修剪历史记录
                self._trim_history(session)

                if result and result.get('text'):
                    logger.info(f"ASR 识别：'{result['text']}'")
                    # 只有当有实际文字时才返回 asr_result
                    return self._send_json_response(handler, {
                        'success': True,
                        'session_id': session_id,
                        'status': 'processed' if result else 'no_speech',
                        'asr_result': result,
                        'is_final': is_final
                    })
                else:
                    # 没有识别到文字，返回空结果
                    logger.info("ASR 未识别到有效语音")
                    return self._send_json_response(handler, {
                        'success': True,
                        'session_id': session_id,
                        'status': 'no_speech',
                        'asr_result': None,
                        'is_final': is_final
                    })

            return self._send_json_response(handler, {
                'success': True,
                'session_id': session_id,
                'status': 'buffered',
                'buffer_size': len(session['audio_buffer'])
            })

        except Exception as e:
            logger.error(f"处理音频块失败：{e}")
            import traceback
            logger.debug(traceback.format_exc())
            return self._send_error(handler, str(e), 500)

    def _detect_emotion(self) -> str:
        """
        检测当前情感（模拟 Vision 情感检测）
        实际项目中应该调用真实的 Vision 模型
        """
        # TODO: 这里应该调用真实的 Vision 模型进行情感检测
        # 现在使用简单的随机模拟
        import random
        emotions = list(EMOTION_TYPES.keys())
        
        # 70% 概率保持上一个情感，30% 概率切换
        if random.random() < 0.7:
            return self._last_emotion
        else:
            new_emotion = random.choice(emotions)
            self._last_emotion = new_emotion
            self._emotion_timestamp = time.time()
            return new_emotion

    def _process_asr(self, session: Dict) -> Optional[Dict]:
        """执行 ASR 识别（只处理最近累积的音频）"""
        if not session['audio_buffer']:
            return None

        # 确保模型已加载
        if not self._ensure_whisper_loaded():
            return None

        try:
            # 只处理当前缓冲区的音频（最近间隔的音频）
            full_audio = b''.join(session['audio_buffer'])
            session['audio_buffer'] = []  # 清空缓冲区

            # 性能优化：使用 delete=True 让系统自动清理临时文件
            import tempfile
            with tempfile.NamedTemporaryFile(suffix='.wav', delete=True) as f:
                f.write(full_audio)
                temp_file_path = f.name
                # 注意：delete=True 时，with 语句结束后文件会自动删除

                try:
                    # 执行识别 - 优化参数提高速度
                    vad_filter = session['asr_config'].get('vad_filter', False)
                    transcribe_params = {
                        'beam_size': session['asr_config'].get('beam_size', 1),
                        'language': session['asr_config'].get('language', 'zh'),
                        'vad_filter': vad_filter,
                        'condition_on_previous_text': False,  # 减少重复
                        'compression_ratio_threshold': 2.5,  # 过滤低质量结果
                    }
                    if vad_filter:
                        transcribe_params['vad_parameters'] = dict(
                            min_silence_duration_ms=session['asr_config'].get('vad_min_silence_ms', 300),
                            min_speech_duration_ms=session['asr_config'].get('vad_min_speech_ms', 200)
                        )
                    
                    segments, info = RealtimeEmotionASRHandler._whisper_model.transcribe(
                        temp_file_path,
                        **transcribe_params
                    )

                text = " ".join([segment.text for segment in segments]).strip()

                # 检测情感（独立于 ASR 结果）
                emotion = self._detect_emotion()
                emotion_emoji = EMOTION_TYPES.get(emotion, '😐')

                # 如果没有识别到文字，只返回情感
                if not text:
                    logger.info("ASR 未识别到有效文字，仅返回情感")
                    return {
                        'text': '',
                        'emotion': emotion,
                        'emotion_emoji': emotion_emoji,
                        'language': None,
                        'language_probability': None
                    }

                # 有文字时，添加到历史并返回带情感的结果
                session['text_history'].append(text)

                # 将情感标签添加到文本结尾
                combined_text = f"{text}({emotion_emoji})"

                return {
                    'text': combined_text,
                    'emotion': emotion,
                    'emotion_emoji': emotion_emoji,
                    'language': info.language if info else None,
                    'language_probability': info.language_probability if info else None
                }

            finally:
                # delete=True 时文件会自动删除，无需手动清理

        except Exception as e:
            logger.error(f"ASR 识别失败：{e}")
            return None

    def handle_end_session(self, handler: BaseHTTPRequestHandler) -> int:
        """结束实时会话"""
        try:
            content_length = int(handler.headers.get('Content-Length', '0'))
            body = handler.rfile.read(content_length)
            data = json.loads(body.decode('utf-8'))

            session_id = data.get('session_id')

            with self._lock:
                if session_id and session_id in self._sessions:
                    # 处理剩余音频
                    session = self._sessions[session_id]
                    if session['audio_buffer']:
                        result = self._process_asr(session)

                    logger.info(f"结束实时会话: {session_id}, 识别文本数: {len(session['text_history'])}")

                    # 返回最终汇总
                    full_text = " ".join(session['text_history'])

                    del self._sessions[session_id]

                    return self._send_json_response(handler, {
                        'success': True,
                        'session_id': session_id,
                        'full_text': full_text,
                        'message': '会话已结束'
                    })

            return self._send_json_response(handler, {
                'success': True,
                'message': '会话不存在或已结束'
            })

        except Exception as e:
            logger.error(f"结束会话失败: {e}")
            return self._send_error(handler, str(e))

    def handle_get_history(self, handler: BaseHTTPRequestHandler) -> int:
        """获取会话历史"""
        try:
            content_length = int(handler.headers.get('Content-Length', '0'))
            body = handler.rfile.read(content_length)
            data = json.loads(body.decode('utf-8'))

            session_id = data.get('session_id')

            with self._lock:
                if session_id and session_id in self._sessions:
                    session = self._sessions[session_id]
                    return self._send_json_response(handler, {
                        'success': True,
                        'session_id': session_id,
                        'text_history': session['text_history'],
                        'emotion_history': session['emotion_history']
                    })

            return self._send_json_response(handler, {
                'success': False,
                'error': '会话不存在'
            })

        except Exception as e:
            logger.error(f"获取历史失败: {e}")
            return self._send_error(handler, str(e))


# 创建全局实例
realtime_emotion_asr_handler = RealtimeEmotionASRHandler()
