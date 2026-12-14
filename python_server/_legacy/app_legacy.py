"""VRM Model Server - VRM模型服务

优化版本：
- 彩色日志输出
- 请求追踪和性能监控
- 美观的终端界面
- 详细的请求反馈
- LLM 对话支持
"""
import os
import sys
import time
import traceback
from datetime import datetime
from typing import Dict, Any, Optional

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import json
from http.server import HTTPServer, BaseHTTPRequestHandler
from socketserver import ThreadingMixIn

from core.config.base import SCRIPT_DIR, OUTPUT_DIR
from core.utils.logger import logger, ColorCodes
from core.utils.terminal_ui import terminal_ui
from core.utils.metrics import request_tracker, performance_monitor
from handlers.static_handler import StaticHandler
from handlers.llm_handler import LLMHandler
from handlers.tts_handler import TTSHandler
from handlers.vision_handler import VisionHandler
from handlers.session_handler import SessionHandler
from handlers.config_handler import get_config_handler
from core.utils.session_manager import session_manager

# 尝试导入 ASR 处理器
try:
    from handlers.asr_handler import ASRHandler
    from handlers.streaming_asr_handler import streaming_asr_handler
    from handlers.realtime_emotion_asr_handler import realtime_emotion_asr_handler
    logger.info("ASR handlers imported successfully")
except Exception as e:
    logger.warning(f"Failed to import ASR handler: {e}")
    ASRHandler = None
    streaming_asr_handler = None
    realtime_emotion_asr_handler = None

try:
    from handlers.fdm_handler import FDMHandler
    logger.info("FDM handler imported successfully")
except Exception as e:
    logger.warning(f"Failed to import FDM handler: {e}")
    FDMHandler = None

# 尝试导入 RAG 处理器
try:
    from handlers.rag_handler import RAGHandler
    logger.info("RAG handler imported successfully")
except Exception as e:
    logger.warning(f"Failed to import RAG handler: {e}")
    RAGHandler = None


class ThreadedHTTPServer(ThreadingMixIn, HTTPServer):
    """多线程HTTP服务器"""
    daemon_threads = True
    allow_reuse_address = True


class APIHandler(BaseHTTPRequestHandler):
    """API 请求处理器"""
    
    protocol_version = 'HTTP/1.1'
    
    def __init__(self, *args, **kwargs):
        self.static_handler = StaticHandler()
        self.llm_handler = LLMHandler()
        self.tts_handler = TTSHandler()
        self.vision_handler = VisionHandler()
        self.asr_handler = ASRHandler() if ASRHandler else None
        self.streaming_asr_handler = streaming_asr_handler
        self.realtime_emotion_asr_handler = realtime_emotion_asr_handler
        self.fdm_handler = FDMHandler() if FDMHandler else None
        self.rag_handler = RAGHandler() if RAGHandler else None
        self.session_handler = SessionHandler()
        self.config_handler = get_config_handler()
        self.request_id = None
        self.request_start_time = None
        super().__init__(*args, **kwargs)
    
    def log_message(self, format, *args):
        """重写日志方法，使用自定义日志系统"""
        pass  # 禁用默认日志，使用自定义日志
    
    def get_client_ip(self) -> str:
        """获取客户端IP"""
        if self.headers.get('X-Forwarded-For'):
            return self.headers.get('X-Forwarded-For').split(',')[0].strip()
        return self.client_address[0]

    def get_query_param(self, param: str) -> str:
        """获取 URL 查询参数"""
        if '?' in self.path:
            query = self.path.split('?', 1)[1]
            params = dict(p.split('=') for p in query.split('&') if '=' in p)
            return params.get(param, '')
        return ''

    def send_cors_headers(self):
        """发送CORS头"""
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')  
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')        
    
    def _start_request_tracking(self):
        """开始请求追踪"""
        self.request_start_time = time.time()
        self.request_id = request_tracker.start_request(
            method=self.command,
            path=self.path,
            client_ip=self.get_client_ip()
        )
    
    def _end_request_tracking(self, status_code: int, bytes_sent: int = 0, error: str = None):
        """结束请求追踪"""
        duration = (time.time() - self.request_start_time) * 1000
        
        metrics = request_tracker.end_request(
            request_id=self.request_id,
            status_code=status_code,
            bytes_sent=bytes_sent,
            error_message=error
        )
        
        # 更新性能监控
        performance_monitor.record_request(
            duration_ms=duration,
            is_error=status_code >= 400
        )
        
        # 更新终端UI统计
        terminal_ui.update_stats(status_code, bytes_sent)
        terminal_ui.add_request_log(
            method=self.command,
            path=self.path,
            status_code=status_code,
            duration=duration,
            client_ip=self.get_client_ip()
        )
        
        # 记录日志
        logger.log_request(
            method=self.command,
            path=self.path,
            status_code=status_code,
            duration=duration,
            client_ip=self.get_client_ip(),
            request_id=self.request_id
        )
    
    def _send_json_response(self, data: dict, status_code: int = 200):
        """发送JSON响应"""
        response_body = json.dumps(data, ensure_ascii=False).encode('utf-8')    
        self.send_response(status_code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')     
        self.send_header('Content-Length', len(response_body))
        self.send_cors_headers()
        self.end_headers()
        self.wfile.write(response_body)
        return len(response_body)
    
    def _send_error_response(self, status_code: int, message: str):
        """发送错误响应"""
        error_data = {
            'error': message,
            'status_code': status_code,
            'timestamp': datetime.now().isoformat(),
            'request_id': self.request_id
        }
        return self._send_json_response(error_data, status_code)

    def _parse_json_body_for_chat(self) -> Optional[Dict[str, Any]]:
        """解析 JSON 请求体（用于 PUT 请求）"""
        try:
            content_length = int(self.headers.get('Content-Length', 0))
            if content_length == 0:
                return None
            body = self.rfile.read(content_length).decode('utf-8')
            return json.loads(body)
        except (json.JSONDecodeError, ValueError) as e:
            logger.error(f"解析 JSON 请求体失败: {e}")
            return None

    def do_OPTIONS(self):
        """处理OPTIONS请求"""
        self._start_request_tracking()
        self.send_response(200)
        self.send_cors_headers()
        self.end_headers()
        self._end_request_tracking(200)
    
    def do_GET(self):
        """处理GET请求"""
        # 直接处理 ASR 和 FDM 请求，不使用请求追踪
        if self.path.startswith('/api/asr/') or self.path == '/api/asr':
            print("=== Handling ASR request ===")
            if self.asr_handler and hasattr(self.asr_handler, 'handle_health'):
                self.asr_handler.handle_health(self)
            else:
                response = {
                    'success': False,
                    'error': 'ASR handler not available'
                }
                response_body = json.dumps(response, ensure_ascii=False).encode('utf-8')
                self.send_response(503)
                self.send_header('Content-Type', 'application/json; charset=utf-8') 
                self.send_header('Content-Length', len(response_body))
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(response_body)
            return
            
        elif self.path.startswith('/api/fdm/') or self.path == '/api/fdm':
            print("=== Handling FDM request ===")
            if self.fdm_handler and hasattr(self.fdm_handler, 'handle_health'):
                self.fdm_handler.handle_health(self)
            else:
                response = {
                    'success': False,
                    'error': 'FDM handler not available'
                }
                response_body = json.dumps(response, ensure_ascii=False).encode('utf-8')
                self.send_response(503)
                self.send_header('Content-Type', 'application/json; charset=utf-8') 
                self.send_header('Content-Length', len(response_body))
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(response_body)
            return
        
        # 其他请求使用正常处理流程
        print("=== do_GET called ===")
        print(f"Path: {self.path}")
        print(f"Command: {self.command}")
        print(f"Headers: {self.headers}")
        self._start_request_tracking()
        bytes_sent = 0
        status_code = 200
        
        try:
            print(f"GET request path: {self.path}")
            logger.info(f"GET request received: {self.path}")
            
            if self.path == '/api/health':
                # 健康检查
                response_body = json.dumps({
                    'status': 'healthy',
                    'service': 'VRM Model Server',
                    'version': '1.1.0',
                    'checks': {
                        'vrm_directory': {
                            'status': 'ok',
                            'path': 'core/assets/VRM',
                            'accessible': True
                        },
                        'vrm_files': {
                            'count': 0,
                            'status': 'warning'
                        }
                    }
                }, ensure_ascii=False).encode('utf-8')
                self.send_response(200)
                self.send_header('Content-Type', 'application/json; charset=utf-8')
                self.send_header('Content-Length', len(response_body))
                self.send_cors_headers()
                self.end_headers()
                self.wfile.write(response_body)
                bytes_sent = len(response_body)
                
            elif self.path == '/api/test':
                # 测试路由
                bytes_sent = self._send_json_response({
                    'success': True,
                    'message': 'Test route works!',
                    'path': self.path
                })
                
            elif self.path == '/api/vrm/list' or self.path == '/api/vrm/models':
                # VRM 列表 (支持 /api/vrm/models 别名)
                result = self.static_handler.handle_vrm_list(self)
                bytes_sent = len(json.dumps(result, ensure_ascii=False).encode('utf-8'))

            elif self.path == '/api/vrm/animations/list':
                # 待机动画列表
                result = self.static_handler.handle_animation_list(self)
                bytes_sent = len(json.dumps(result, ensure_ascii=False).encode('utf-8'))

            elif self.path == '/api/vrm/upload':
                # VRM 文件上传
                bytes_sent = self.static_handler.handle_vrm_upload(self)

            elif self.path == '/api/stats':
                # 服务器统计接口
                result = self._handle_stats()
                bytes_sent = self._send_json_response(result)
                
            elif self.path == '/api/llm/configs':
                # LLM 配置列表
                bytes_sent = self.llm_handler.handle_get_configs(self)
                
            elif self.path == '/api/llm/config/active' or self.path == '/api/llm/configs/active':
                # 获取当前活动配置
                bytes_sent = self.llm_handler.handle_get_active_config(self)
                
            elif self.path == '/api/tts/configs':
                # TTS 配置列表
                bytes_sent = self.tts_handler.handle_get_configs(self)
                
            elif self.path == '/api/tts/config/active' or self.path == '/api/tts/configs/active':
                # 获取当前 TTS 配置
                bytes_sent = self.tts_handler.handle_get_active_config(self)
                
            elif self.path == '/api/tts/emotions':
                # 获取情感预设
                bytes_sent = self.tts_handler.handle_get_emotions(self)
                
            elif self.path == '/api/tts/voices':
                # 获取可用语音列表
                bytes_sent = self.tts_handler.handle_get_voices(self)
                
            elif self.path == '/api/vision/configs':
                # 视觉情感配置列表
                bytes_sent = self.vision_handler.handle_get_configs(self)
                
            elif self.path == '/api/vision/config/active':
                # 获取当前视觉情感配置
                bytes_sent = self.vision_handler.handle_get_active_config(self)
                
            elif self.path == '/api/vision/emotions':
                # 获取情感类型列表
                bytes_sent = self.vision_handler.handle_get_emotions(self)
                
            elif self.path == '/api/rag/content':
                # RAG 文件内容 (别名)
                if self.rag_handler:
                    bytes_sent = self.rag_handler.handle_get_knowledge_content(self)
                else:
                    status_code = 503
                    bytes_sent = self._send_error_response(503, "RAG handler not available")

            elif self.path == '/api/session/list':
                # 列出所有会话
                bytes_sent = self.session_handler.handle_list_sessions(self)

            elif self.path.startswith('/api/chat/sessions'):
                # 前端聊天会话 API (RESTful 风格)
                if self.path == '/api/chat/sessions' or self.path == '/api/chat/sessions/':
                    # GET /api/chat/sessions - 列出所有会话
                    bytes_sent = self.session_handler.handle_list_sessions(self)
                else:
                    # GET /api/chat/sessions/<id> - 获取会话详情
                    session_id = self.path.replace('/api/chat/sessions/', '').split('/')[0]
                    if session_id:
                        data = {'session_id': session_id}
                        bytes_sent = self.session_handler.handle_get_session_with_data(self, data)
                    else:
                        status_code = 400
                        bytes_sent = self._send_error_response(400, "缺少会话 ID")

            elif self.path.startswith('/api/chat/sessions/') and '/messages' in self.path:
                # GET /api/chat/sessions/<id>/messages - 获取会话消息
                parts = self.path.replace('/api/chat/sessions/', '').split('/')
                if len(parts) >= 2 and parts[1] == 'messages':
                    session_id = parts[0]
                    session_data = session_manager.load_session(session_id)
                    if session_data:
                        result = {
                            'success': True,
                            'session_id': session_id,
                            'messages': session_data.get('messages', [])
                        }
                        bytes_sent = self._send_json_response(result)
                    else:
                        status_code = 404
                        bytes_sent = self._send_error_response(404, "会话不存在")
                else:
                    status_code = 400
                    bytes_sent = self._send_error_response(400, "无效的请求路径")
                
            elif self.path == '/api/config/server':
                # 获取服务器配置
                bytes_sent = self.config_handler.handle_get_server_config(self)

            elif self.path == '/api/config/llm':
                # 获取 LLM 配置
                bytes_sent = self.config_handler.handle_get_llm_configs(self)

            elif self.path == '/api/config/tts':
                # 获取 TTS 配置
                bytes_sent = self.config_handler.handle_get_tts_configs(self)

            elif self.path == '/api/config/vision':
                # 获取 Vision 配置
                bytes_sent = self.config_handler.handle_get_vision_configs(self)

            elif self.path == '/api/config/rag':
                # 获取 RAG 配置
                bytes_sent = self.config_handler.handle_get_rag_config(self)

            elif self.path == '/api/config/backups':
                # 列出备份
                bytes_sent = self.config_handler.handle_list_backups(self)

            elif self.path == '/api/expression/list':
                # 表情文件列表
                bytes_sent = self._handle_expression_list()
                
            elif self.path.startswith('/vrm/'):
                vrm_name = self.path[5:]
                bytes_sent, status_code = self.static_handler.handle_vrm_file(self, vrm_name)
                
            elif self.path.startswith('/assets/'):
                file_path = self.path[1:]
                bytes_sent, status_code = self.static_handler.handle_assets_file(self, file_path)
                
            elif self.path.startswith('/output/'):
                # 输出文件（表情和音频）
                file_path = self.path[8:]
                full_path = os.path.join(OUTPUT_DIR, file_path)
                logger.info(f"Output file request: path={self.path}, file_path={file_path}, full_path={full_path}")
                if os.path.exists(full_path) and os.path.isfile(full_path):
                    self.send_response(200)
                    self.send_header('Content-Type', self.static_handler._get_content_type(full_path))
                    self.send_header('Content-Length', os.path.getsize(full_path))
                    self.send_cors_headers()
                    self.end_headers()
                    with open(full_path, 'rb') as f:
                        self.wfile.write(f.read())
                    bytes_sent = os.path.getsize(full_path)
                else:
                    logger.error(f"Output file not found: {full_path}")
                    status_code = 404
                    bytes_sent = self._send_error_response(404, "File not found")
                
            else:
                # 尝试从Web目录加载静态文件
                web_dir = os.path.join(SCRIPT_DIR, '..', 'Web')
                file_path = self.path.lstrip('/')
                if not file_path:
                    file_path = 'index.html'
                full_path = os.path.join(web_dir, file_path)
                if os.path.exists(full_path) and os.path.isfile(full_path):
                    # 使用static_handler的_get_content_type方法
                    content_type = self.static_handler._get_content_type(full_path)
                    self.send_response(200)
                    self.send_header('Content-Type', content_type)
                    self.send_header('Content-Length', os.path.getsize(full_path))
                    self.send_cors_headers()
                    self.end_headers()
                    with open(full_path, 'rb') as f:
                        self.wfile.write(f.read())
                    bytes_sent = os.path.getsize(full_path)
                else:
                    status_code = 404
                    bytes_sent = self._send_error_response(404, f"路径未找到: {self.path}")
                
        except Exception as e:
            status_code = 500
            error_msg = str(e)
            logger.error(f"请求处理错误 [{self.request_id}]: {error_msg}")
            logger.debug(traceback.format_exc())
            bytes_sent = self._send_error_response(500, error_msg)
            self._end_request_tracking(status_code, bytes_sent, error_msg)
            return
        
        self._end_request_tracking(status_code, bytes_sent)
    
    def do_POST(self):
        """处理POST请求"""
        self._start_request_tracking()
        bytes_sent = 0
        status_code = 200
        
        try:
            if self.path == '/api/llm/chat':
                # LLM 对话
                bytes_sent = self.llm_handler.handle_chat(self)
                
            elif self.path == '/api/llm/chat/history':
                # 带历史记录的对话
                bytes_sent = self.llm_handler.handle_chat_with_history(self)

            elif self.path == '/api/llm/chat/voice':
                # 语音对话
                bytes_sent = self.llm_handler.handle_voice_chat(self)

            elif self.path == '/api/llm/chat/stream':
                # 流式对话（TTS+FDM并发）
                bytes_sent = self.llm_handler.handle_stream_chat(self)

            # ==================== 前端聊天 API (RESTful 风格) ====================
            elif self.path == '/api/chat/stream':
                # 前端流式对话接口 - 转发到 LLM handler
                bytes_sent = self.llm_handler.handle_stream_chat(self)

            elif self.path == '/api/chat/sessions' or self.path == '/api/chat/sessions/':
                # POST /api/chat/sessions - 创建新会话
                bytes_sent = self.session_handler.handle_create_session(self)

            elif self.path.startswith('/api/chat/sessions/') and self.command == 'DELETE':
                # DELETE /api/chat/sessions/<id> - 删除会话
                session_id = self.path.replace('/api/chat/sessions/', '').split('/')[0]
                if session_id:
                    data = {'session_id': session_id}
                    bytes_sent = self.session_handler.handle_delete_session_with_data(self, data)
                else:
                    status_code = 400
                    bytes_sent = self._send_error_response(400, "缺少会话 ID")

            elif self.path.startswith('/api/chat/sessions/') and self.command == 'PUT':
                # PUT /api/chat/sessions/<id> - 更新会话名称
                parts = self.path.replace('/api/chat/sessions/', '').split('/')
                session_id = parts[0] if parts else None
                if session_id:
                    data = self._parse_json_body_for_chat()
                    if data is None:
                        data = {}
                    data['session_id'] = session_id
                    bytes_sent = self.session_handler.handle_update_session_name_with_data(self, data)
                else:
                    status_code = 400
                    bytes_sent = self._send_error_response(400, "缺少会话 ID")

            elif self.path == '/api/llm/config/active' or self.path == '/api/llm/configs/active':
                # 设置活动配置
                bytes_sent = self.llm_handler.handle_set_active_config(self)
                
            elif self.path == '/api/rag/status':
                # RAG 知识库状态
                if self.rag_handler:
                    bytes_sent = self.rag_handler.handle_get_knowledge_status(self)
                else:
                    status_code = 503
                    bytes_sent = self._send_error_response(503, "RAG handler not available")

            elif self.path == '/api/rag/retrieve':
                # RAG 检索
                if self.rag_handler:
                    bytes_sent = self.rag_handler.handle_retrieve(self)
                else:
                    status_code = 503
                    bytes_sent = self._send_error_response(503, "RAG handler not available")
                    
            elif self.path == '/api/rag/chat':
                # RAG 增强对话
                if self.rag_handler:
                    bytes_sent = self.rag_handler.handle_chat_with_rag(self)
                else:
                    status_code = 503
                    bytes_sent = self._send_error_response(503, "RAG handler not available")
                    
            elif self.path == '/api/rag/upload':
                # RAG 上传 (别名)
                if self.rag_handler:
                    bytes_sent = self.rag_handler.handle_upload_knowledge(self)
                else:
                    status_code = 503
                    bytes_sent = self._send_error_response(503, "RAG handler not available")

            elif self.path == '/api/rag/list':
                # RAG 文件列表 (别名)
                if self.rag_handler:
                    bytes_sent = self.rag_handler.handle_get_knowledge_files(self)
                else:
                    status_code = 503
                    bytes_sent = self._send_error_response(503, "RAG handler not available")

            elif self.path == '/api/rag/delete':
                # RAG 文件删除 (别名)
                if self.rag_handler:
                    bytes_sent = self.rag_handler.handle_delete_knowledge_file(self)
                else:
                    status_code = 503
                    bytes_sent = self._send_error_response(503, "RAG handler not available")

            elif self.path == '/api/rag/rebuild':
                # RAG 索引重建 (别名)
                if self.rag_handler:
                    bytes_sent = self.rag_handler.handle_rebuild_knowledge_index(self)
                else:
                    status_code = 503
                    bytes_sent = self._send_error_response(503, "RAG handler not available")

            elif self.path == '/api/llm/config' or self.path == '/api/llm/configs':
                # 添加新配置
                bytes_sent = self.llm_handler.handle_add_config(self)
                
            elif self.path == '/api/llm/config/delete' or self.path == '/api/llm/configs/delete':
                # 删除配置
                bytes_sent = self.llm_handler.handle_delete_config(self)
                
            elif self.path == '/api/llm/test':
                # 测试 LLM 配置
                bytes_sent = self.llm_handler.handle_test_config(self)
                
            elif self.path == '/api/tts/synthesize':
                # TTS 语音合成
                bytes_sent = self.tts_handler.handle_synthesize(self)
                
            elif self.path == '/api/tts/config/active':
                # 设置 TTS 活动配置
                bytes_sent = self.tts_handler.handle_set_active_config(self)
                
            elif self.path == '/api/tts/config':
                # 添加 TTS 配置
                bytes_sent = self.tts_handler.handle_add_config(self)
                
            elif self.path == '/api/tts/config/delete':
                # 删除 TTS 配置
                bytes_sent = self.tts_handler.handle_delete_config(self)
                
            elif self.path == '/api/vision/analyze':
                # 分析图像（Base64）
                bytes_sent = self.vision_handler.handle_analyze_base64(self)
                
            elif self.path == '/api/vision/analyze/file':
                # 分析图像文件
                bytes_sent = self.vision_handler.handle_analyze_file(self)
                
            elif self.path == '/api/vision/config/active':
                # 设置视觉情感活动配置
                bytes_sent = self.vision_handler.handle_set_active_config(self)
                
            elif self.path == '/api/vision/config':
                # 添加视觉情感配置
                bytes_sent = self.vision_handler.handle_add_config(self)
                
            elif self.path == '/api/vision/config/delete':
                # 删除视觉情感配置
                bytes_sent = self.vision_handler.handle_delete_config(self)
                
            elif self.path == '/api/vision/reset':
                # 重置视觉情感状态
                bytes_sent = self.vision_handler.handle_reset_state(self)
                
            elif self.path == '/api/asr/transcribe' or self.path == '/api/audio/transcribe':
                # ASR 语音识别 (也支持 /api/audio/transcribe 别名)
                if self.asr_handler:
                    bytes_sent = self.asr_handler.handle_transcribe(self)
                else:
                    bytes_sent = self._send_error_response(503, 'ASR handler not available')

            elif self.path == '/api/asr/stream/start':
                # 开始流式 ASR 会话
                if self.streaming_asr_handler:
                    bytes_sent = self.streaming_asr_handler.handle_stream_start(self)
                else:
                    bytes_sent = self._send_error_response(503, 'Streaming ASR handler not available')

            elif self.path == '/api/asr/stream/audio':
                # 发送音频块进行实时识别
                if self.streaming_asr_handler:
                    bytes_sent = self.streaming_asr_handler.handle_stream_audio(self)
                else:
                    bytes_sent = self._send_error_response(503, 'Streaming ASR handler not available')

            elif self.path == '/api/asr/stream/end':
                # 结束流式 ASR 会话
                if self.streaming_asr_handler:
                    bytes_sent = self.streaming_asr_handler.handle_stream_end(self)
                else:
                    bytes_sent = self._send_error_response(503, 'Streaming ASR handler not available')

            elif self.path == '/api/asr/simple-transcribe':
                # 简单语音识别
                if self.streaming_asr_handler:
                    bytes_sent = self.streaming_asr_handler.handle_simple_transcribe(self)
                else:
                    bytes_sent = self._send_error_response(503, 'Streaming ASR handler not available')

            elif self.path == '/api/realtime/start':
                # 开始实时情感+语音会话
                if self.realtime_emotion_asr_handler:
                    bytes_sent = self.realtime_emotion_asr_handler.handle_start_session(self)
                else:
                    bytes_sent = self._send_error_response(503, 'Realtime handler not available')

            elif self.path == '/api/realtime/audio':
                # 发送音频块进行实时处理
                if self.realtime_emotion_asr_handler:
                    bytes_sent = self.realtime_emotion_asr_handler.handle_audio_chunk(self)
                else:
                    bytes_sent = self._send_error_response(503, 'Realtime handler not available')

            elif self.path == '/api/realtime/end':
                # 结束实时会话
                if self.realtime_emotion_asr_handler:
                    bytes_sent = self.realtime_emotion_asr_handler.handle_end_session(self)
                else:
                    bytes_sent = self._send_error_response(503, 'Realtime handler not available')

            elif self.path == '/api/realtime/history':
                # 获取会话历史
                if self.realtime_emotion_asr_handler:
                    bytes_sent = self.realtime_emotion_asr_handler.handle_get_history(self)
                else:
                    bytes_sent = self._send_error_response(503, 'Realtime handler not available')
                
            elif self.path == '/api/fdm/audio2expression':
                # FDM 音频到表情转换
                if self.fdm_handler:
                    bytes_sent = self.fdm_handler.handle_audio2expression(self)
                else:
                    bytes_sent = self._send_error_response(503, 'FDM handler not available')

            elif self.path == '/api/llm/audio-chat-stream':
                # 音频输入 → ASR → LLM → 句子拆分 → TTS+FDM 并发
                if self.asr_handler and self.llm_handler:
                    bytes_sent = self.llm_handler.handle_audio_chat_stream(self, self.asr_handler, self.fdm_handler)
                else:
                    bytes_sent = self._send_error_response(503, 'ASR or LLM handler not available')

            elif self.path == '/api/llm/emotion-chat':
                # 情感对话：ASR(可选) + Vision(可选) + LLM → 句子拆分 → TTS + FDM
                if self.llm_handler:
                    bytes_sent = self.llm_handler.handle_emotion_chat(
                        self,
                        asr_handler=self.asr_handler,
                        vision_handler=self.vision_handler,
                        fdm_handler=self.fdm_handler
                    )
                else:
                    bytes_sent = self._send_error_response(503, 'LLM handler not available')

            # ==================== 会话管理接口 ====================
            elif self.path == '/api/session/create':
                # 创建新会话
                bytes_sent = self.session_handler.handle_create_session(self)
                
            elif self.path == '/api/session/list':
                # 列出所有会话
                bytes_sent = self.session_handler.handle_list_sessions(self)
                
            elif self.path == '/api/session/get':
                # 获取会话详情
                bytes_sent = self.session_handler.handle_get_session(self)
                
            elif self.path == '/api/session/delete':
                # 删除会话
                bytes_sent = self.session_handler.handle_delete_session(self)

            elif self.path == '/api/session/delete_qa':
                # 删除单个问答
                bytes_sent = self.session_handler.handle_delete_qa(self)

            elif self.path == '/api/session/update_name':
                # 更新会话名称
                bytes_sent = self.session_handler.handle_update_session_name(self)

            elif self.path == '/api/session/rollback':
                # 回滚会话
                bytes_sent = self.session_handler.handle_rollback_session(self)

            # ==================== 配置管理 API ====================
            elif self.path == '/api/config/server/update':
                # 更新服务器配置
                bytes_sent = self.config_handler.handle_update_server_config(self)

            elif self.path == '/api/config/llm/add':
                # 添加 LLM 配置
                bytes_sent = self.config_handler.handle_add_llm_config(self)

            elif self.path == '/api/config/llm/update':
                # 更新 LLM 配置
                bytes_sent = self.config_handler.handle_update_llm_config(self)

            elif self.path == '/api/config/llm/active':
                # 设置活动 LLM 配置
                bytes_sent = self.config_handler.handle_set_active_llm_config(self)

            elif self.path == '/api/config/llm/delete':
                # 删除 LLM 配置
                bytes_sent = self.config_handler.handle_delete_llm_config(self)

            elif self.path == '/api/config/tts/add':
                # 添加 TTS 配置
                bytes_sent = self.config_handler.handle_add_tts_config(self)

            elif self.path == '/api/config/tts/active':
                # 设置活动 TTS 配置
                bytes_sent = self.config_handler.handle_set_active_tts_config(self)

            elif self.path == '/api/config/tts/delete':
                # 删除 TTS 配置
                bytes_sent = self.config_handler.handle_delete_tts_config(self)

            elif self.path == '/api/config/vision/active':
                # 设置活动 Vision 配置
                bytes_sent = self.config_handler.handle_set_active_vision_config(self)

            elif self.path == '/api/config/rag/update':
                # 更新 RAG 配置
                bytes_sent = self.config_handler.handle_update_rag_config(self)

            elif self.path == '/api/config/rag/file/delete':
                # 删除 RAG 文件
                bytes_sent = self.config_handler.handle_delete_rag_file(self)

            elif self.path == '/api/config/rag/file/upload':
                # 上传 RAG 文件
                bytes_sent = self.config_handler.handle_upload_rag_file(self)

            elif self.path == '/api/config/backup/create':
                # 创建配置备份
                bytes_sent = self.config_handler.handle_create_backup(self)

            elif self.path == '/api/config/backup/restore':
                # 恢复配置备份
                bytes_sent = self.config_handler.handle_restore_backup(self)

            elif self.path == '/api/config/backup/delete':
                # 删除配置备份
                bytes_sent = self.config_handler.handle_delete_backup(self)

            else:
                status_code = 404
                bytes_sent = self._send_error_response(404, f"路径未找到: {self.path}")
                
        except Exception as e:
            status_code = 500
            error_msg = str(e)
            logger.error(f"请求处理错误 [{self.request_id}]: {error_msg}")
            logger.debug(traceback.format_exc())
            bytes_sent = self._send_error_response(500, error_msg)
            self._end_request_tracking(status_code, bytes_sent, error_msg)
            return
        
        self._end_request_tracking(status_code, bytes_sent)
    
    def _handle_stats(self) -> dict:
        """处理统计信息请求"""
        return {
            'server': {
                'name': 'VRM Model Server',
                'version': '1.2.0',
                'uptime': terminal_ui.stats.uptime,
            },
            'requests': request_tracker.get_summary(),
            'performance': performance_monitor.get_stats(),
            'paths': request_tracker.get_path_summary()
        }

    def _handle_expression_list(self):
        """处理表情文件列表"""
        try:
            import os
            import json

            logger.info(f"OUTPUT_DIR: {OUTPUT_DIR}")

            expression_dir = os.path.join(OUTPUT_DIR, 'expression')
            expressions_dir = os.path.join(OUTPUT_DIR, 'expressions')
            audio_dir = os.path.join(OUTPUT_DIR, 'audio')

            logger.info(f"Expression directory: {expression_dir}")
            logger.info(f"Expressions directory: {expressions_dir}")
            logger.info(f"Audio directory: {audio_dir}")

            files = []

            def scan_expression_dir(dir_path):
                """扫描表情目录并返回文件列表"""
                found_files = []
                if os.path.exists(dir_path) and os.path.isdir(dir_path):
                    logger.info(f"Listing files in {dir_path}")
                    all_files = os.listdir(dir_path)
                    logger.info(f"All files in {dir_path}: {all_files}")

                    for file_name in all_files:
                        logger.info(f"Checking file: {file_name}")
                        if file_name.endswith('.json'):
                            logger.info(f"Found JSON file: {file_name}")
                            expression_path = os.path.join(os.path.basename(dir_path), file_name).replace('\\', '/')
                            audio_path = None
                            base_name = os.path.splitext(file_name)[0]
                            if os.path.exists(audio_dir) and os.path.isdir(audio_dir):
                                for audio_file in os.listdir(audio_dir):
                                    if base_name in audio_file and (audio_file.endswith('.mp3') or audio_file.endswith('.wav')):
                                        audio_path = os.path.join('audio', audio_file).replace('\\', '/')
                                        break
                                if not audio_path and base_name.startswith('fdm_'):
                                    simple_name = base_name[4:]
                                    for audio_file in os.listdir(audio_dir):
                                        if simple_name in audio_file and (audio_file.endswith('.mp3') or audio_file.endswith('.wav')):
                                            audio_path = os.path.join('audio', audio_file).replace('\\', '/')
                                            break
                                if not audio_path:
                                    parts = base_name.split('_')
                                    if len(parts) >= 3:
                                        emotion = parts[-1]
                                        hash_part = parts[-2] if len(parts) >= 2 else ''
                                        for audio_file in os.listdir(audio_dir):
                                            if audio_file.endswith('.mp3') or audio_file.endswith('.wav'):
                                                if emotion in audio_file and hash_part in audio_file:
                                                    audio_path = os.path.join('audio', audio_file).replace('\\', '/')
                                                    break
                            found_files.append({
                                'name': file_name,
                                'path': f'/output/{expression_path}',
                                'audioPath': f'/output/{audio_path}' if audio_path else None
                            })
                return found_files

            files.extend(scan_expression_dir(expression_dir))
            files.extend(scan_expression_dir(expressions_dir))

            if os.path.exists(OUTPUT_DIR) and os.path.isdir(OUTPUT_DIR):
                for file_name in os.listdir(OUTPUT_DIR):
                    if file_name.endswith('.json'):
                        expression_path = file_name
                        audio_path = None
                        base_name = os.path.splitext(file_name)[0]
                        if os.path.exists(audio_dir) and os.path.isdir(audio_dir):
                            for audio_file in os.listdir(audio_dir):
                                if base_name in audio_file and (audio_file.endswith('.mp3') or audio_file.endswith('.wav')):
                                    audio_path = os.path.join('audio', audio_file).replace('\\', '/')
                                    break
                        files.append({
                            'name': file_name,
                            'path': f'/output/{expression_path}',
                            'audioPath': f'/output/{audio_path}' if audio_path else None
                        })

            logger.info(f"Found {len(files)} expression files")
            
            response_body = json.dumps({
                'files': files,
                'count': len(files)
            }, ensure_ascii=False).encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', len(response_body))
            self.send_cors_headers()
            self.end_headers()
            self.wfile.write(response_body)
            return len(response_body)
        except Exception as e:
            import json
            logger.error(f"获取表情文件列表失败: {e}")
            error_response = json.dumps({
                'files': [],
                'count': 0,
                'error': str(e)
            }, ensure_ascii=False).encode('utf-8')
            self.send_response(500)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', len(error_response))
            self.send_cors_headers()
            self.end_headers()
            self.wfile.write(error_response)
            return len(error_response)


def run_server(host='127.0.0.1', port=8081):
    """运行服务器"""
    # 显示启动横幅
    terminal_ui.show_banner(host, port)
    
    # 记录服务器启动
    apis = [
        "GET  /api/health            : 健康检查",
        "GET  /api/vrm/list          : VRM模型列表",
        "GET  /api/stats             : 服务器统计",
        "GET  /api/llm/configs       : LLM配置列表",
        "GET  /api/llm/config/active : 获取当前LLM配置",
        "POST /api/llm/chat          : LLM对话",
        "POST /api/llm/chat/history  : 带历史记录的对话",
        "POST /api/llm/chat/voice    : 语音对话(语音输入→LLM回复)",
        "POST /api/llm/chat/stream  : 流式对话(短句TTS+表情)",
        "POST /api/llm/config/active : 切换LLM配置",
        "POST /api/llm/config        : 添加LLM配置",
        "POST /api/llm/config/delete : 删除LLM配置",
        "POST /api/llm/test          : 测试LLM配置",
        "GET  /api/tts/configs       : TTS配置列表",
        "GET  /api/tts/config/active : 获取当前TTS配置",
        "GET  /api/tts/emotions      : 获取情感预设",
        "GET  /api/tts/voices        : 获取可用语音列表",
        "POST /api/tts/synthesize    : TTS语音合成",
        "POST /api/tts/config/active : 切换TTS配置",
        "POST /api/tts/config        : 添加TTS配置",
        "POST /api/tts/config/delete : 删除TTS配置",
        "GET  /api/vision/configs    : 视觉情感配置列表",
        "GET  /api/vision/config/active : 获取当前视觉情感配置",
        "GET  /api/vision/emotions   : 获取情感类型列表",
        "POST /api/vision/analyze    : 分析图像情感(Base64)",
        "POST /api/vision/analyze/file : 分析图像文件情感",
        "POST /api/vision/config/active : 切换视觉情感配置",
        "POST /api/vision/config     : 添加视觉情感配置",
        "POST /api/vision/config/delete : 删除视觉情感配置",
        "POST /api/vision/reset      : 重置视觉情感状态",
        "GET  /api/asr/health        : ASR 健康检查",
        "POST /api/asr/transcribe    : ASR 语音识别",
        "GET  /api/fdm/health        : FDM 健康检查",
        "POST /api/fdm/audio2expression : 音频到表情转换",
        "GET  /api/rag/status       : RAG 知识库状态",
        "POST /api/rag/retrieve     : RAG 检索",
        "POST /api/rag/chat        : RAG 增强对话",
        "POST /api/rag/upload      : RAG 知识库上传",
        "GET  /api/expression/list   : 表情文件列表",
        "GET  /output/*              : 获取输出文件（表情和音频）",
        "GET  /vrm/*                 : 获取VRM文件",
        "GET  /assets/*              : 获取资源文件"
    ]
    logger.log_server_start(host, port, apis)

    # 显示帮助信息
    terminal_ui.show_help()

    # 预加载模型以加快首次请求速度
    logger.info("="*50)
    logger.info("正在预加载模型...")
    logger.info("="*50)

    # 预加载 FDM 模型
    try:
        from handlers.fdm_handler import FDMHandler
        fdm_handler = FDMHandler()
        if hasattr(fdm_handler, '_ensure_model_loaded'):
            logger.info("预加载 FDM LAM 模型...")
            fdm_handler._ensure_model_loaded()
            logger.info("FDM 模型预加载完成")
    except Exception as e:
        logger.warning(f"FDM 模型预加载失败 (非致命): {e}")

    # 预加载 ASR 模型
    try:
        from handlers.asr_handler import ASRHandler
        asr_handler = ASRHandler()
        if hasattr(asr_handler, '_ensure_model_loaded'):
            logger.info("预加载 ASR Whisper 模型...")
            asr_handler._ensure_model_loaded()
            logger.info("ASR 模型预加载完成")
    except Exception as e:
        logger.warning(f"ASR 模型预加载失败 (非致命): {e}")

    logger.info("="*50)
    logger.info("模型预加载完成，服务器启动中...")
    logger.info("="*50)

    # 创建并启动服务器
    server = ThreadedHTTPServer((host, port), APIHandler)
    
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print(f"\n\n{ColorCodes.YELLOW}正在关闭服务器...{ColorCodes.RESET}")
        server.shutdown()
        
        # 显示关闭统计
        print(f"\n{ColorCodes.CYAN}{'='*50}{ColorCodes.RESET}")
        print(f"  {ColorCodes.BOLD}服务器运行统计:{ColorCodes.RESET}")
        print(f"    运行时间: {ColorCodes.YELLOW}{terminal_ui.stats.uptime}{ColorCodes.RESET}")
        print(f"    总请求数: {ColorCodes.GREEN}{terminal_ui.stats.total_requests}{ColorCodes.RESET}")
        print(f"    成功率: {ColorCodes.GREEN}{terminal_ui.stats.success_rate:.1f}%{ColorCodes.RESET}")
        print(f"    发送数据: {ColorCodes.YELLOW}{terminal_ui._format_bytes(terminal_ui.stats.total_bytes_sent)}{ColorCodes.RESET}")
        print(f"{ColorCodes.CYAN}{'='*50}{ColorCodes.RESET}\n")
        
        logger.info("服务器已关闭")


if __name__ == '__main__':
    run_server()
