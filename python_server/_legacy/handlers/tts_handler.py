"""TTS 处理器 - 处理语音合成相关 API 请求"""
import json
import asyncio
from typing import Dict, Any, Optional
from http.server import BaseHTTPRequestHandler
from pathlib import Path

from core.config.tts import (
    TTSConfig,
    get_tts_config_manager,
    get_active_tts_config,
    TTSConfigManager
)
from core.clients.tts import TTSClient, TTSError, TTSResponse
from core.utils.logger import logger


class TTSHandler:
    """TTS API 处理器"""
    
    def __init__(self):
        self.config_manager = get_tts_config_manager()
    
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
            content_length = int(handler.headers.get('Content-Length', 0))
            if content_length > 0:
                body = handler.rfile.read(content_length).decode('utf-8')
                return json.loads(body)
            return {}
        except Exception as e:
            logger.error(f"解析 JSON 请求体失败: {e}")
            return None
    
    def handle_get_configs(self, handler: BaseHTTPRequestHandler) -> int:
        """获取所有 TTS 配置"""
        logger.info("收到获取 TTS 配置列表请求")
        try:
            configs = self.config_manager.list_configs()
            emotions = self.config_manager.get_emotion_presets()
            voices = self.config_manager.get_available_voices()
            
            result = {
                'success': True,
                'configs': configs,
                'emotions': emotions,
                'voices': voices,
                'active_config': self.config_manager.active_config_name
            }
            logger.info(f"返回 {len(configs)} 个 TTS 配置")
            return self._send_json_response(handler, result)
        except Exception as e:
            logger.error(f"获取 TTS 配置失败: {e}")
            return self._send_error(handler, str(e), 500)
    
    def handle_get_active_config(self, handler: BaseHTTPRequestHandler) -> int:
        """获取当前活动配置"""
        try:
            config = self.config_manager.get_active_config()
            result = {
                'success': True,
                'config': {
                    'name': config.name,
                    'voice': config.voice,
                    'emotion': config.emotion,
                    'rate': config.rate,
                    'pitch': config.pitch,
                    'volume': config.volume,
                    'output_dir': config.output_dir
                }
            }
            return self._send_json_response(handler, result)
        except Exception as e:
            logger.error(f"获取活动配置失败: {e}")
            return self._send_error(handler, str(e), 500)
    
    def handle_set_active_config(self, handler: BaseHTTPRequestHandler) -> int:
        """设置活动配置"""
        logger.info("收到设置 TTS 活动配置请求")
        data = self._parse_json_body(handler)
        if data is None:
            logger.error("无效的 JSON 请求体")
            return self._send_error(handler, "无效的 JSON 请求体")
        
        config_name = data.get('config_name')
        if not config_name:
            logger.error("缺少配置名称")
            return self._send_error(handler, "缺少配置名称")
        
        try:
            logger.info(f"尝试切换 TTS 配置到: {config_name}")
            if self.config_manager.set_active_config(config_name):
                logger.info(f"成功切换 TTS 配置到: {config_name}")
                return self._send_json_response(handler, {
                    'success': True,
                    'message': f'已切换到配置: {config_name}',
                    'active_config': config_name
                })
            else:
                logger.error(f"TTS 配置不存在: {config_name}")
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
            config = TTSConfig(
                name=name,
                voice=data.get('voice', 'zh-CN-XiaoxiaoNeural'),
                emotion=data.get('emotion', 'neutral'),
                rate=data.get('rate', '+0%'),
                pitch=data.get('pitch', '+0Hz'),
                volume=data.get('volume', '+0%'),
                output_dir=data.get('output_dir', '')
            )
            
            self.config_manager.add_config(config)
            logger.info(f"已添加 TTS 配置: {name}")
            
            return self._send_json_response(handler, {
                'success': True,
                'message': f'已添加配置: {name}',
                'config': {
                    'name': config.name,
                    'voice': config.voice,
                    'emotion': config.emotion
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
                logger.info(f"已删除 TTS 配置: {name}")
                return self._send_json_response(handler, {
                    'success': True,
                    'message': f'已删除配置: {name}'
                })
            else:
                return self._send_error(handler, f"配置不存在或无法删除: {name}")
        except Exception as e:
            logger.error(f"删除配置失败: {e}")
            return self._send_error(handler, str(e), 500)
    
    def handle_synthesize(self, handler: BaseHTTPRequestHandler) -> int:
        """处理语音合成请求"""
        logger.info("收到 TTS 语音合成请求")
        data = self._parse_json_body(handler)
        if data is None:
            logger.error("无效的 JSON 请求体")
            return self._send_error(handler, "无效的 JSON 请求体")
        
        text = data.get('text')
        if not text:
            logger.error("缺少文本内容")
            return self._send_error(handler, "缺少文本内容")
        
        logger.info(f"合成文本: {text[:50]}..." if len(text) > 50 else f"合成文本: {text}")
        
        # 获取可选参数
        emotion = data.get('emotion')
        voice = data.get('voice')
        auto_emotion = data.get('auto_emotion', False)
        config_name = data.get('config_name')
        
        try:
            # 获取配置
            if config_name:
                config = self.config_manager.get_config(config_name)
                if config is None:
                    return self._send_error(handler, f"配置不存在: {config_name}")
            else:
                config = self.config_manager.get_active_config()
            
            # 创建客户端
            client = TTSClient(config)
            
            # 运行异步合成
            loop = asyncio.new_event_loop()
            asyncio.set_event_loop(loop)
            
            if auto_emotion:
                response = loop.run_until_complete(
                    client.synthesize_with_auto_emotion(text)
                )
            else:
                response = loop.run_until_complete(
                    client.synthesize(text, emotion=emotion, voice=voice)
                )
            
            loop.close()
            
            if response.success:
                logger.info(f"语音合成成功: {response.audio_path}, 时长: {response.duration:.2f}s")
                result = {
                    'success': True,
                    'audio_path': response.audio_path,
                    'text': response.text,
                    'emotion': response.emotion,
                    'voice': response.voice,
                    'duration': response.duration
                }
                return self._send_json_response(handler, result)
            else:
                logger.error(f"语音合成失败: {response.error}")
                return self._send_error(handler, response.error or "合成失败", 500)
                
        except Exception as e:
            logger.error(f"语音合成失败: {e}")
            return self._send_error(handler, str(e), 500)
    
    def handle_get_emotions(self, handler: BaseHTTPRequestHandler) -> int:
        """获取所有情感预设"""
        try:
            emotions = self.config_manager.get_emotion_presets()
            return self._send_json_response(handler, {
                'success': True,
                'emotions': emotions
            })
        except Exception as e:
            logger.error(f"获取情感预设失败: {e}")
            return self._send_error(handler, str(e), 500)
    
    def handle_get_voices(self, handler: BaseHTTPRequestHandler) -> int:
        """获取可用语音列表"""
        try:
            voices = self.config_manager.get_available_voices()
            return self._send_json_response(handler, {
                'success': True,
                'voices': voices
            })
        except Exception as e:
            logger.error(f"获取语音列表失败: {e}")
            return self._send_error(handler, str(e), 500)
