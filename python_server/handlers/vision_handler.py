"""视觉情感处理器 - 处理视觉情感识别相关 API 请求"""
import json
from typing import Dict, Any, Optional
from http.server import BaseHTTPRequestHandler
from pathlib import Path

from core.config.vision import (
    VisionConfig,
    get_vision_config_manager,
    get_active_vision_config,
    VisionConfigManager
)
from core.clients.vision import VisionClient, VisionError, VisionAnalysisResult
from core.utils.logger import logger


class VisionHandler:
    """视觉情感 API 处理器"""
    
    def __init__(self):
        self.config_manager = get_vision_config_manager()
    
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
            
            logger.debug(f"解析 JSON 请求体, Content-Length: {content_length}")
            
            if content_length > 0:
                body = handler.rfile.read(content_length).decode('utf-8')
                logger.debug(f"请求体内容长度: {len(body)}")
                return json.loads(body)
            return {}
        except json.JSONDecodeError as e:
            logger.error(f"JSON 解析失败: {e}")
            return None
        except Exception as e:
            logger.error(f"解析 JSON 请求体失败: {e}")
            return None
    
    def handle_get_configs(self, handler: BaseHTTPRequestHandler) -> int:
        """获取所有视觉情感配置"""
        logger.info("收到获取视觉情感配置列表请求")
        try:
            configs = self.config_manager.list_configs()
            emotions = self.config_manager.get_emotion_types()
            emotion_chinese = self.config_manager.get_emotion_chinese()
            backends = self.config_manager.get_detector_backends()
            
            result = {
                'success': True,
                'configs': configs,
                'emotion_types': emotions,
                'emotion_chinese': emotion_chinese,
                'detector_backends': backends,
                'active_config': self.config_manager.active_config_name
            }
            logger.info(f"返回 {len(configs)} 个视觉情感配置")
            return self._send_json_response(handler, result)
        except Exception as e:
            logger.error(f"获取视觉情感配置失败: {e}")
            return self._send_error(handler, str(e), 500)
    
    def handle_get_active_config(self, handler: BaseHTTPRequestHandler) -> int:
        """获取当前活动配置"""
        try:
            config = self.config_manager.get_active_config()
            result = {
                'success': True,
                'config': {
                    'name': config.name,
                    'detector_backend': config.detector_backend,
                    'skip_frames': config.skip_frames,
                    'buffer_size': config.buffer_size,
                    'required_persistence': config.required_persistence,
                    'confidence_threshold': config.confidence_threshold,
                    'enable_enhancement': config.enable_enhancement
                }
            }
            return self._send_json_response(handler, result)
        except Exception as e:
            logger.error(f"获取活动配置失败: {e}")
            return self._send_error(handler, str(e), 500)
    
    def handle_set_active_config(self, handler: BaseHTTPRequestHandler) -> int:
        """设置活动配置"""
        logger.info("收到设置视觉情感活动配置请求")
        data = self._parse_json_body(handler)
        if data is None:
            logger.error("无效的 JSON 请求体")
            return self._send_error(handler, "无效的 JSON 请求体")
        
        config_name = data.get('config_name')
        if not config_name:
            logger.error("缺少配置名称")
            return self._send_error(handler, "缺少配置名称")
        
        try:
            logger.info(f"尝试切换视觉情感配置到: {config_name}")
            if self.config_manager.set_active_config(config_name):
                logger.info(f"成功切换视觉情感配置到: {config_name}")
                return self._send_json_response(handler, {
                    'success': True,
                    'message': f'已切换到配置: {config_name}',
                    'active_config': config_name
                })
            else:
                logger.error(f"视觉情感配置不存在: {config_name}")
                return self._send_error(handler, f"配置不存在: {config_name}")
        except Exception as e:
            logger.error(f"切换配置失败: {e}")
            return self._send_error(handler, str(e), 500)
    
    def handle_add_config(self, handler: BaseHTTPRequestHandler) -> int:
        """添加新配置"""
        data = self._parse_json_body(handler)
        if data is None:
            return self._send_error(handler, "无效的 JSON 请求体")
        
        name = data.get('name')
        if not name:
            return self._send_error(handler, "缺少配置名称")
        
        try:
            config = VisionConfig(
                name=name,
                detector_backend=data.get('detector_backend', 'opencv'),
                skip_frames=data.get('skip_frames', 2),
                buffer_size=data.get('buffer_size', 5),
                required_persistence=data.get('required_persistence', 3),
                confidence_threshold=data.get('confidence_threshold', 35.0),
                enable_enhancement=data.get('enable_enhancement', True)
            )
            
            self.config_manager.add_config(config)
            logger.info(f"已添加视觉情感配置: {name}")
            
            return self._send_json_response(handler, {
                'success': True,
                'message': f'已添加配置: {name}',
                'config': {
                    'name': config.name,
                    'detector_backend': config.detector_backend,
                    'skip_frames': config.skip_frames
                }
            })
        except Exception as e:
            logger.error(f"添加配置失败: {e}")
            return self._send_error(handler, str(e), 500)
    
    def handle_delete_config(self, handler: BaseHTTPRequestHandler) -> int:
        """删除配置"""
        data = self._parse_json_body(handler)
        if data is None:
            return self._send_error(handler, "无效的 JSON 请求体")
        
        name = data.get('name')
        if not name:
            return self._send_error(handler, "缺少配置名称")
        
        if name == 'default':
            return self._send_error(handler, "不能删除默认配置")
        
        try:
            if self.config_manager.delete_config(name):
                logger.info(f"已删除视觉情感配置: {name}")
                return self._send_json_response(handler, {
                    'success': True,
                    'message': f'已删除配置: {name}'
                })
            else:
                return self._send_error(handler, f"配置不存在或无法删除: {name}")
        except Exception as e:
            logger.error(f"删除配置失败: {e}")
            return self._send_error(handler, str(e), 500)
    
    def handle_analyze_base64(self, handler: BaseHTTPRequestHandler) -> int:
        """分析 Base64 图像"""
        logger.info("收到视觉情感分析请求 (Base64)")
        data = self._parse_json_body(handler)
        if data is None:
            logger.error("无效的 JSON 请求体")
            return self._send_error(handler, "无效的 JSON 请求体")
        
        base64_image = data.get('image')
        if not base64_image:
            logger.error("缺少图像数据")
            return self._send_error(handler, "缺少图像数据")
        
        config_name = data.get('config_name')
        
        try:
            # 获取配置
            if config_name:
                config = self.config_manager.get_config(config_name)
                if config is None:
                    return self._send_error(handler, f"配置不存在: {config_name}")
            else:
                config = self.config_manager.get_active_config()
            
            # 创建客户端并分析
            client = VisionClient(config)
            result = client.analyze_base64(base64_image)
            
            if result.success:
                emotions_data = []
                for emotion in result.emotions:
                    emotions_data.append({
                        'dominant_emotion': emotion.dominant_emotion,
                        'emotions': emotion.emotions,
                        'confidence': emotion.confidence,
                        'region': emotion.region,
                        'face_detected': emotion.face_detected
                    })
                
                logger.info(f"视觉情感分析成功: 检测到 {result.face_count} 张人脸, 处理时间: {result.processing_time_ms}ms")
                return self._send_json_response(handler, {
                    'success': True,
                    'face_count': result.face_count,
                    'emotions': emotions_data,
                    'processing_time_ms': result.processing_time_ms
                })
            else:
                logger.error(f"视觉情感分析失败: {result.error}")
                return self._send_error(handler, result.error or "分析失败", 500)
                
        except Exception as e:
            logger.error(f"图像分析失败: {e}")
            return self._send_error(handler, str(e), 500)
    
    def handle_analyze_file(self, handler: BaseHTTPRequestHandler) -> int:
        """分析图像文件"""
        data = self._parse_json_body(handler)
        if data is None:
            return self._send_error(handler, "无效的 JSON 请求体")
        
        image_path = data.get('image_path')
        if not image_path:
            return self._send_error(handler, "缺少图像路径")
        
        config_name = data.get('config_name')
        
        try:
            # 获取配置
            if config_name:
                config = self.config_manager.get_config(config_name)
                if config is None:
                    return self._send_error(handler, f"配置不存在: {config_name}")
            else:
                config = self.config_manager.get_active_config()
            
            # 创建客户端并分析
            client = VisionClient(config)
            result = client.analyze_file(image_path)
            
            if result.success:
                emotions_data = []
                for emotion in result.emotions:
                    emotions_data.append({
                        'dominant_emotion': emotion.dominant_emotion,
                        'emotions': emotion.emotions,
                        'confidence': emotion.confidence,
                        'region': emotion.region,
                        'face_detected': emotion.face_detected
                    })
                
                return self._send_json_response(handler, {
                    'success': True,
                    'face_count': result.face_count,
                    'emotions': emotions_data,
                    'processing_time_ms': result.processing_time_ms
                })
            else:
                return self._send_error(handler, result.error or "分析失败", 500)
                
        except Exception as e:
            logger.error(f"图像分析失败: {e}")
            return self._send_error(handler, str(e), 500)
    
    def handle_get_emotions(self, handler: BaseHTTPRequestHandler) -> int:
        """获取情感类型列表"""
        try:
            emotions = self.config_manager.get_emotion_types()
            emotion_chinese = self.config_manager.get_emotion_chinese()
            return self._send_json_response(handler, {
                'success': True,
                'emotions': emotions,
                'emotion_chinese': emotion_chinese
            })
        except Exception as e:
            logger.error(f"获取情感类型失败: {e}")
            return self._send_error(handler, str(e), 500)
    
    def handle_reset_state(self, handler: BaseHTTPRequestHandler) -> int:
        """重置视觉情感识别状态"""
        try:
            client = VisionClient(self.config_manager.get_active_config())
            client.reset_state()
            logger.info("视觉情感识别状态已重置")
            return self._send_json_response(handler, {
                'success': True,
                'message': '状态已重置'
            })
        except Exception as e:
            logger.error(f"重置状态失败: {e}")
            return self._send_error(handler, str(e), 500)
