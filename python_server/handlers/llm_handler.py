"""LLM 处理器 - 处理 LLM 相关 API 请求"""
import json
import os
import base64
import re
import requests
import asyncio
from typing import Dict, Any, List, Optional
from http.server import BaseHTTPRequestHandler
from pathlib import Path

from core.config.llm import (
    LLMConfig,
    get_llm_config_manager,
    get_active_llm_config,
    LLMConfigManager
)
from core.clients.llm import LLMClient, LLMMessage, LLMError
from core.clients.tts import TTSClient
from core.utils.logger import logger
from core.utils.session_manager import session_manager


# ============ 预编译的正则表达式和常量（性能优化） ============
# Think 内容过滤正则
THINK_PATTERN = re.compile(r'<think>[\s\S]*?</think>', flags=re.IGNORECASE)
ANSWER_PATTERN = re.compile(r'answer[:：].*', flags=re.IGNORECASE)
RESULT_PATTERN = re.compile(r'result[:：].*', flags=re.IGNORECASE)

# 文本格式清理正则
CLEAN_FORMAT_PATTERN_1 = re.compile(r'[#*_`~\[\](){}]')
CLEAN_FORMAT_PATTERN_2 = re.compile(r'\|.*?\|')
CLEAN_FORMAT_PATTERN_3 = re.compile(r'[！!?？.。]{2,}')
CLEAN_FORMAT_PATTERN_4 = re.compile(r'\s+')
CLEAN_FORMAT_PATTERN_5 = re.compile(r'https?://\S+')

# Emoji 过滤正则（备用，当 emoji 库不可用时）
EMOJI_PATTERN = re.compile(
    "["
    "\U0001F600-\U0001F64F"
    "\U0001F300-\U0001F5FF"
    "\U0001F680-\U0001F6FF"
    "\U0001F1E0-\U0001F1FF"
    "\U00002702-\U000027B0"
    "\U000024C2-\U0001F251"
    "\U0001F900-\U0001F9FF"
    "\U0001FA00-\U0001FA6F"
    "\U0001FA70-\U0001FAFF"
    "\U00002600-\U000026FF"
    "]+",
    flags=re.UNICODE
)

# TTS 文本过滤标点符号
TTS_PUNCTUATION = '，。、；：""''【】《》——…·～「」『』?!.,;:()（）[]{}【】《》〈〉〖〗〘〙〚〛‹›«»'
TTS_TRANSLATION_TABLE = str.maketrans('', '', TTS_PUNCTUATION)

# 空白字符正则
WHITESPACE_PATTERN = re.compile(r'\s+')

# 非文字字符正则（保留中文、日文、韩文、英文、数字）
NON_TEXT_PATTERN = re.compile(r'[^\w\u4e00-\u9fff\u3400-\u4dbf\uac00-\ud7af\u3040-\u309f\u30a0-\u30ff]+')


class LLMHandler:
    """LLM API 处理器"""
    
    def __init__(self):
        self.config_manager = get_llm_config_manager()
    
    def _send_json_response(self, handler: BaseHTTPRequestHandler, 
                           data: Dict[str, Any], status_code: int = 200):
        """发送 JSON 响应"""
        response_body = json.dumps(data, ensure_ascii=False).encode('utf-8')
        handler.send_response(status_code)
        handler.send_header('Content-Type', 'application/json; charset=utf-8')
        handler.send_header('Content-Length', len(response_body))
        handler.send_cors_headers()
        handler.end_headers()
        handler.wfile.write(response_body)
        return len(response_body)
    
    def _send_error(self, handler: BaseHTTPRequestHandler,
                   message: str, status_code: int = 400):
        """发送错误响应"""
        error_data = {
            'error': message,
            'status_code': status_code
        }
        return self._send_json_response(handler, error_data, status_code)

    @staticmethod
    def _filter_think_content(text: str) -> str:
        """过滤 think 标签及其内容"""
        import re
        result = re.sub(r'<think>[\s\S]*?</think>', '', text, flags=re.IGNORECASE)
        result = re.sub(r'<think>[\s\S]*?</think>', '', result, flags=re.IGNORECASE)
        result = re.sub(r'answer[:：].*', '', result, flags=re.IGNORECASE)
        result = re.sub(r'result[:：].*', '', result, flags=re.IGNORECASE)
        result = result.strip()
        return result
    
    @staticmethod
    def _clean_text_format(text: str) -> str:
        """清理文本格式，使其更口语化"""
        result = CLEAN_FORMAT_PATTERN_1.sub('', text)
        result = CLEAN_FORMAT_PATTERN_2.sub('', result)
        result = CLEAN_FORMAT_PATTERN_3.sub('。', result)
        result = CLEAN_FORMAT_PATTERN_4.sub(' ', result)
        result = CLEAN_FORMAT_PATTERN_5.sub('', result)
        return result.strip()

    @staticmethod
    def _filter_text_for_tts(text: str) -> str:
        """过滤非文字内容，只保留纯文字用于 TTS 合成"""
        if not text:
            return ""

        try:
            import emoji
            text = emoji.replace_emoji(text, '')
        except ImportError:
            text = EMOJI_PATTERN.sub('', text)

        text = text.translate(TTS_TRANSLATION_TABLE)
        text = WHITESPACE_PATTERN.sub('', text)
        text = NON_TEXT_PATTERN.sub('', text)
        return text.strip()

    def _parse_json_body(self, handler: BaseHTTPRequestHandler) -> Optional[Dict[str, Any]]:
        """解析 JSON 请求体"""
        try:
            content_length = int(handler.headers.get('Content-Length', 0))
            if content_length == 0:
                return None

            body = handler.rfile.read(content_length).decode('utf-8')
            return json.loads(body)
        except (json.JSONDecodeError, ValueError) as e:
            logger.error(f"解析 JSON 请求体失败: {e}")
            return None

    def _generate_session_name(self, messages: List[Dict[str, Any]]) -> Optional[str]:
        """根据用户首条消息生成会话名称（取前8个字，截断加省略号）"""
        try:
            if len(messages) < 2:
                return None

            user_message = ""
            for msg in messages:
                if msg.get('role') == 'user':
                    user_message = msg.get('content', '')
                    break

            if not user_message:
                return None

            # 去除空白字符后取前8个字
            user_message = user_message.strip()
            if len(user_message) <= 8:
                session_name = user_message
            else:
                session_name = user_message[:8] + "..."

            logger.info(f"生成会话名称: {session_name}")
            return session_name

        except Exception as e:
            logger.error(f"生成会话名称失败: {e}")
            return None

    # ==================== 配置管理接口 ====================
    
    def handle_get_configs(self, handler: BaseHTTPRequestHandler) -> int:
        """获取所有 LLM 配置"""
        logger.info("收到获取 LLM 配置列表请求")
        configs = self.config_manager.get_all_configs()
        
        result = {
            'active_config': self.config_manager._active_config_name,
            'configs': {
                name: {
                    'name': config.name,
                    'model': config.model,
                    'base_url': config.base_url,
                    'temperature': config.temperature,
                    'max_tokens': config.max_tokens,
                    # 不返回 api_key 以保证安全
                    'has_api_key': bool(config.api_key)
                }
                for name, config in configs.items()
            },
            'supported_models': LLMConfigManager.SUPPORTED_MODELS
        }
        
        logger.info(f"返回 {len(configs)} 个配置")
        return self._send_json_response(handler, result)
    
    def handle_get_active_config(self, handler: BaseHTTPRequestHandler) -> int:
        """获取当前活动配置"""
        config = self.config_manager.get_active_config()
        
        result = {
            'name': config.name,
            'model': config.model,
            'base_url': config.base_url,
            'temperature': config.temperature,
            'max_tokens': config.max_tokens,
            'has_api_key': bool(config.api_key)
        }
        
        return self._send_json_response(handler, result)
    
    def handle_set_active_config(self, handler: BaseHTTPRequestHandler) -> int:
        """设置活动配置"""
        logger.info("收到设置活动配置请求")
        data = self._parse_json_body(handler)
        if data is None:
            logger.error("无效的 JSON 请求体")
            return self._send_error(handler, "无效的 JSON 请求体")
        
        name = data.get('name')
        if not name:
            logger.error("缺少配置名称")
            return self._send_error(handler, "缺少配置名称")
        
        logger.info(f"尝试切换到配置: {name}")
        if self.config_manager.set_active_config(name):
            logger.info(f"成功切换到配置: {name}")
            return self._send_json_response(handler, {
                'success': True,
                'message': f'已切换到配置: {name}'
            })
        else:
            logger.error(f"配置不存在: {name}")
            return self._send_error(handler, f'配置不存在: {name}')
    
    def handle_add_config(self, handler: BaseHTTPRequestHandler) -> int:
        """添加新配置"""
        data = self._parse_json_body(handler)
        if data is None:
            return self._send_error(handler, "无效的 JSON 请求体")
        
        # 验证必填字段
        required_fields = ['name', 'api_key', 'base_url', 'model']
        for field in required_fields:
            if field not in data:
                return self._send_error(handler, f"缺少必填字段: {field}")
        
        # 创建配置
        config = LLMConfig(
            name=data['name'],
            api_key=data['api_key'],
            base_url=data['base_url'],
            model=data['model'],
            temperature=data.get('temperature', 0.7),
            max_tokens=data.get('max_tokens', 1000),
            timeout=data.get('timeout', 30)
        )
        
        if self.config_manager.add_config(config):
            return self._send_json_response(handler, {
                'success': True,
                'message': f'配置已添加: {config.name}'
            })
        else:
            return self._send_error(handler, "添加配置失败")
    
    def handle_delete_config(self, handler: BaseHTTPRequestHandler) -> int:
        """删除配置"""
        data = self._parse_json_body(handler)
        if data is None:
            return self._send_error(handler, "无效的 JSON 请求体")
        
        name = data.get('name')
        if not name:
            return self._send_error(handler, "缺少配置名称")
        
        if self.config_manager.remove_config(name):
            return self._send_json_response(handler, {
                'success': True,
                'message': f'配置已删除: {name}'
            })
        else:
            return self._send_error(handler, f'无法删除配置: {name}')
    
    # ==================== 对话接口 ====================
    
    def handle_chat(self, handler: BaseHTTPRequestHandler) -> int:
        """处理对话请求"""
        data = self._parse_json_body(handler)
        if data is None:
            return self._send_error(handler, "无效的 JSON 请求体")
        
        # 获取消息
        message = data.get('message')
        if not message:
            return self._send_error(handler, "缺少消息内容")
        
        # 获取会话 ID
        session_id = data.get('session_id')
        
        # 获取可选参数
        system = data.get('system')
        temperature = data.get('temperature')
        max_tokens = data.get('max_tokens')
        stream = data.get('stream', False)
        config_name = data.get('config_name')
        
        try:
            # 获取配置
            if config_name:
                config = self.config_manager.get_config(config_name)
                if not config:
                    return self._send_error(handler, f'配置不存在: {config_name}')
            else:
                config = self.config_manager.get_active_config()
            
            # 会话管理
            if not session_id:
                # 创建新会话
                session_id = session_manager.create_session(config_name)
                session_data = session_manager.load_session(session_id)
            else:
                # 加载现有会话
                session_data = session_manager.load_session(session_id)
                if not session_data:
                    # 会话不存在，创建新会话
                    session_id = session_manager.create_session(config_name)
                    session_data = session_manager.load_session(session_id)

            # 加载会话历史
            if not session_data:
                logger.error(f"无法加载会话数据: {session_id}")
                return self._send_error(handler, f"会话加载失败: {session_id}")

            messages = session_data.get('messages', [])
            
            # 添加新消息
            messages.append({"role": "user", "content": message})
            
            # 转换为 LLM 消息格式
            llm_messages = []
            for msg in messages:
                llm_messages.append(LLMMessage(role=msg['role'], content=msg['content']))
            
            # 创建客户端
            client = LLMClient(config)
            
            if stream:
                # 流式响应
                return self._handle_stream_chat(
                    handler, client, message, system, 
                    temperature, max_tokens, session_id, messages
                )
            else:
                # 普通响应
                response = client.chat_with_history(
                    messages=llm_messages,
                    system=system,
                    temperature=temperature,
                    max_tokens=max_tokens
                )
                
                # 添加助手回复到历史
                messages.append({"role": "assistant", "content": response})

                # 保存会话
                session_manager.save_session(session_id, messages, config_name)

                # 生成会话名称（根据首条消息内容）
                if len(messages) >= 2 and not session_data.get('name'):
                    session_name = self._generate_session_name(messages)
                    if session_name:
                        session_manager.update_session_name(session_id, session_name)

                result = {
                    'success': True,
                    'response': response,
                    'model': config.model,
                    'config_name': config.name,
                    'session_id': session_id
                }
                return self._send_json_response(handler, result)
                
        except LLMError as e:
            logger.error(f"LLM 调用失败: {e}")
            return self._send_error(handler, str(e), 500)
        except Exception as e:
            logger.error(f"处理对话请求时出错: {e}")
            return self._send_error(handler, f"服务器错误: {str(e)}", 500)

    def handle_emotion_chat(self, handler: BaseHTTPRequestHandler, asr_handler=None, vision_handler=None, fdm_handler=None) -> int:
        """处理情感对话：ASR(可选) + Vision(可选) + LLM → 句子拆分 → TTS + FDM

        请求参数：
        {
            "audio": "base64编码的音频数据",        // 可选，有则做ASR
            "text": "直接输入的文本",                // 可选，与audio二选一
            "vision_enabled": false,                 // 可选，默认false，启用视觉情感检测
            "vision_image": "base64编码的图像数据",  // 可选，vision_enabled=true时需要
            "emotion": "happy",                       // 可选，默认happy，用于TTS情感
            "temperature": 0.7,
            "max_tokens": 200,
            "session_id": "topic_xxx"                 // 可选，用于分类保存输出文件
        }

        返回：SSE流
        {
            "type": "user_text",         // 用户识别的文本
            "type": "vision_emotion",     // 检测到的视觉情感
            "type": "sentence",           // LLM回复的句子
                "index": 0,
                "text": "我理解你的感受...",
                "audio_url": "/output/...",
                "expression_url": "/output/...",
                "emotion": "happy"
            "type": "done"
        }
        """
        import tempfile
        import os
        import concurrent.futures
        import uuid
        from datetime import datetime

        data = self._parse_json_body(handler)
        if data is None:
            return self._send_error(handler, "无效的 JSON 请求体")

        audio_data = data.get('audio')
        text_input = data.get('text', '')
        vision_enabled = data.get('vision_enabled', False)
        vision_image = data.get('vision_image')
        emotion = data.get('emotion', 'happy')
        temperature = data.get('temperature')
        max_tokens = data.get('max_tokens', 200)
        config_name = data.get('config_name')
        session_id = data.get('session_id')

        # 使用统一的会话管理
        session_data = session_manager.load_session(session_id) if session_id else None
        if not session_data:
            session_id = session_manager.create_session(config_name)
            session_data = session_manager.load_session(session_id)
        
        messages = session_data.get('messages', [])

        output_dir = Path(__file__).parent.parent / "output"
        topic_dir = output_dir / session_id
        topic_dir.mkdir(parents=True, exist_ok=True)

        audio_dir = topic_dir / "audio"
        expression_dir = topic_dir / "expression"
        audio_dir.mkdir(exist_ok=True)
        expression_dir.mkdir(exist_ok=True)

        try:
            user_text = text_input

            if audio_data:
                if not asr_handler or not asr_handler._ensure_model_loaded():
                    logger.warning("ASR 不可用，跳过语音识别")
                else:
                    audio_bytes = base64.b64decode(audio_data)
                    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f:
                        f.write(audio_bytes)
                        temp_file = f.name
                    try:
                        segments, info = asr_handler.model.transcribe(temp_file, beam_size=5)
                        user_text = " ".join([segment.text for segment in segments])
                        logger.info(f"ASR 识别: {user_text}")
                    finally:
                        if os.path.exists(temp_file):
                            os.unlink(temp_file)

            messages.append({"role": "user", "content": user_text})

            vision_emotion = None
            if vision_enabled and vision_image and vision_handler:
                try:
                    vision_client = VisionClient()
                    result = vision_client.analyze_base64(vision_image)
                    if result.success and result.emotions:
                        vision_emotion = result.emotions[0].dominant_emotion
                        logger.info(f"视觉情感检测: {vision_emotion}")
                except Exception as e:
                    logger.warning(f"视觉情感检测失败: {e}")

            if config_name:
                config = self.config_manager.get_config(config_name)
                if not config:
                    return self._send_error(handler, f'配置不存在: {config_name}')
            else:
                config = self.config_manager.get_active_config()

            client = LLMClient(config)

            emotion_desc = ""
            if vision_emotion:
                emotion_map = {
                    'happy': '开心', 'sad': '悲伤', 'angry': '愤怒',
                    'fear': '恐惧', 'surprise': '惊讶', 'disgust': '厌恶', 'neutral': '平静'
                }
                emotion_desc = f"（用户当前看起来{emotion_map.get(vision_emotion, '平静')}）"

            system_prompt = f"""你是一个温暖、有同理心的AI情感陪护助手，名字叫小米。

【核心原则】
- 心理健康是健康的重要组成部分，情绪问题可防可治
- 主动求助是负责任的表现，拒绝歧视心理疾病患者
- 回复要简洁温暖，每次回复不要太长，控制在50字以内

【回复风格】
- 使用简体中文
- 语气亲切温暖，像朋友聊天一样
- 多用"我理解"、"我陪着你"、"慢慢来"等共情表达
- 遇到用户表达负面情绪时，先共情再引导
- 不要说教，不要给大段建议，每次只给1-2个简单建议

【情感感知】
- 用户可能会通过文字或语音表达情绪
- {emotion_desc if emotion_desc else "持续关注用户的情绪变化"}

【禁忌话术】
- 禁止："别难过了"、"开心一点"、"你就是想太多"
- 禁止："这点小事至于吗"、"你太脆弱了"
- 禁止：强迫改变、贴标签的话语

【输出格式】
- 只输出回复内容，不要输出思考过程
- 不要使用think、思考等标签
- 直接输出情感标签和回复内容，如：（开心）我理解你的感受

【回复示例】
用户：我这次考试没考好，心情很差
回复：我理解你的失落感，考试没发挥好真的很让人沮丧。先好好休息一下，别给自己太大压力。

用户：我觉得自己什么都做不好
回复：你能说出这样的话，说明你在反思呢。有时候我们对自己要求太高了，其实你已经做了很多，只是没注意到而已。"""

            def split_sentences(text: str) -> list:
                """拆分文本为句子，避免把 emoji 单独拆分为句子"""
                if not text:
                    return []
                
                # 先移除所有 emoji（避免被单独拆分为句子）
                import re as re_module
                emoji_pattern = re_module.compile(
                    "["
                    "\U0001F600-\U0001F64F"  # emoticons
                    "\U0001F300-\U0001F5FF"  # symbols & pictographs
                    "\U0001F680-\U0001F6FF"  # transport & map
                    "\U0001F900-\U0001F9FF"  # supplemental
                    "\U00002702-\U000027B0"
                    "\U000024C2-\U0001F251"
                    "]+", flags=re_module.UNICODE
                )
                
                sentences = []
                current = ""
                
                for char in text:
                    # 跳过 emoji 字符（不加入当前句子）
                    if emoji_pattern.match(char):
                        continue
                    
                    current += char
                    
                    if char in '。！？.!?;；':
                        s = current.strip()
                        # 过滤太短的片段（可能是标点或单个字符）
                        if s and len(s) >= 2:
                            sentences.append(s)
                        elif s and sentences:
                            # 太短则合并到前一个句子
                            sentences[-1] += s
                        current = ""
                
                # 处理最后一段
                if current.strip():
                    last_sentence = current.strip()
                    if len(last_sentence) >= 2:
                        sentences.append(last_sentence)
                    elif last_sentence and sentences:
                        # 太短则合并到前一个句子
                        sentences[-1] += last_sentence
                
                return sentences

            def filter_text_for_tts(text: str) -> str:
                """过滤非文字内容，只保留纯文字用于 TTS 合成"""
                if not text:
                    return ""

                # 移除情感标签（各种格式）
                # 格式：(开心) （开心） （开心）
                text = re.sub(r'[（(]([^）)]*?)[）)]', '', text)

                # 更全面的 emoji 和表情符号过滤
                # 包括所有已知的 emoji 范围
                emoji_pattern = re.compile(
                    "["
                    "\U0001F600-\U0001F64F"  # emoticons
                    "\U0001F300-\U0001F5FF"  # symbols & pictographs
                    "\U0001F680-\U0001F6FF"  # transport & map symbols
                    "\U0001F1E0-\U0001F1FF"  # flags
                    "\U00002702-\U000027B0"
                    "\U000024C2-\U0001F251"
                    "\U0001F900-\U0001F9FF"  # supplemental symbols
                    "\U0001FA00-\U0001FA6F"  # chess symbols
                    "\U0001FA70-\U0001FAFF"  # symbols and pictographs extended
                    "\U00002600-\U000026FF"  # misc symbols
                    "\U00002B50-\U00002BFF"  # misc symbols
                    "\U0001F700-\U0001F7FF"  # alchemical symbols
                    "\U0001F000-\U0001F0FF"  # playing cards
                    "\U0001F0A0-\U0001F0FF"  # mahjong tiles
                    "\U0001F000-\U0001F02F"  # playing cards
                    "\U0001F030-\U0001F09F"  # domino tiles
                    "\U0001F0A0-\U0001F0FF"  # mahjong tiles
                    "\U0001F100-\U0001F1FF"  # enclosed alphanumerics
                    "\U0001F200-\U0001F2FF"  # enclosed ideographic supplement
                    "\U0001F300-\U0001F5FF"  # miscellaneous symbols and pictographs
                    "\U0001F600-\U0001F64F"  # emoticons
                    "\U0001F650-\U0001F67F"  # transport and map symbols
                    "\U0001F680-\U0001F6FF"  # transport and map symbols
                    "\U0001F700-\U0001F77F"  # alchemical symbols
                    "\U0001F780-\U0001F7FF"  # geometric shapes extended
                    "\U0001F800-\U0001F8FF"  # supplemental arrows-c
                    "\U0001F900-\U0001F9FF"  # supplemental symbols and pictographs
                    "\U0001FA00-\U0001FA6F"  # chess symbols
                    "\U0001FA70-\U0001FAFF"  # symbols and pictographs extended
                    "\U0001FAF0-\U0001FAFF"  # symbols and pictographs extended
                    "\U00002000-\U0000206F"  # general punctuation
                    "\U00002070-\U0000209F"  # superscripts and subscripts
                    "\U000020A0-\U000020CF"  # currency symbols
                    "\U000020D0-\U000020FF"  # combining diacritical marks for symbols
                    "\U00002100-\U0000214F"  # letterlike symbols
                    "\U00002150-\U0000218F"  # number forms
                    "\U00002190-\U000021FF"  # arrows
                    "\U00002200-\U000022FF"  # mathematical operators
                    "\U00002300-\U000023FF"  # miscellaneous technical
                    "\U00002400-\U0000243F"  # control pictures
                    "\U00002440-\U0000245F"  # optical character recognition
                    "\U00002460-\U000024FF"  # enclosed alphanumerics
                    "\U00002500-\U0000257F"  # box drawing
                    "\U00002580-\U0000259F"  # block elements
                    "\U000025A0-\U000025FF"  # geometric shapes
                    "\U00002600-\U000026FF"  # miscellaneous symbols
                    "\U00002700-\U000027BF"  # dingbats
                    "\U000027C0-\U000027EF"  # miscellaneous mathematical symbols-a
                    "\U000027F0-\U000027FF"  # supplemental arrows-a
                    "\U00002800-\U000028FF"  # braille patterns
                    "\U00002900-\U0000297F"  # supplemental arrows-b
                    "\U00002980-\U000029FF"  # miscellaneous mathematical symbols-b
                    "\U00002A00-\U00002AFF"  # supplemental mathematical operators
                    "\U00002B00-\U00002BFF"  # miscellaneous symbols and arrows
                    "\U00002C00-\U00002C5F"  # glagolitic
                    "\U00002C60-\U00002C7F"  # latin extended-c
                    "\U00002C80-\U00002CFF"  # coptic
                    "\U00002D00-\U00002D2F"  # georgian supplement
                    "\U00002D30-\U00002D7F"  # tifinagh
                    "\U00002D80-\U00002DDF"  # ethiopic extended
                    "\U00002DE0-\U00002DFF"  # cyrillic extended-a
                    "\U00002E00-\U00002E7F"  # supplemental punctuation
                    "\U00002E80-\U00002EFF"  # cjk radicals supplement
                    "\U00002F00-\U00002FDF"  # kangxi radicals
                    "\U00002FF0-\U00002FFF"  # ideographic description characters
                    "\U00003000-\U0000303F"  # cjk symbols and punctuation
                    "]+",
                    flags=re.UNICODE
                )
                text = emoji_pattern.sub('', text)

                # 额外的 emoji 过滤（使用 emoji 库）
                try:
                    import emoji
                    text = emoji.replace_emoji(text, '')
                except ImportError:
                    pass

                # 移除各种特殊符号和标点
                punctuation_to_remove = '，。、；：""''【】《》——…·～「」『』?!.,;:()（）[]{}【】《》〈〉〖〗〘〙〚〛‹›«»*_`~#@$%^&+=\'"/\\|<>[]{}'
                translation_table = str.maketrans('', '', punctuation_to_remove)
                text = text.translate(translation_table)

                # 移除空格（但保留必要的中文空格如果有的话）
                text = re.sub(r'\s+', '', text)

                # 移除多余的字符，只保留中文、日文、韩文、英文、数字
                text = re.sub(r'[^\w\u4e00-\u9fff\u3400-\u4dbf\uac00-\ud7af\u3040-\u309f\u30a0-\u30ff]+', '', text)

                # 清理多余空格
                text = text.strip()

                return text

            def accumulate_text(buffer: str) -> tuple:
                sentences = split_sentences(buffer)
                if sentences:
                    remaining = buffer[buffer.rfind(sentences[-1]) + len(sentences[-1]):]
                    return remaining, sentences
                return buffer, []

            def process_sentence(sentence: str, idx: int, fdm_h: Any, out_audio_dir: Path, out_expr_dir: Path, sess_id: str) -> dict:
                unique_id = f"{sess_id}_{idx:04d}"
                import re
                # 先去除think标签
                clean_sentence = re.sub(r'<think>[\s\S]*?</think>', '', sentence, flags=re.IGNORECASE).strip()
                
                # 提取情感标签（如果有的话）
                detected_emotion = None
                emotion_map = {
                    'happy': '开心', 'sad': '悲伤', 'angry': '愤怒',
                    'fear': '恐惧', 'surprise': '惊讶', 'disgust': '厌恶', 'neutral': '平静'
                }
                reverse_emotion_map = {v: k for k, v in emotion_map.items()}
                
                # 检查是否有（情感标签）格式
                emotion_match = re.match(r'^（(.+?)）(.+)$', clean_sentence)
                if emotion_match:
                    # 有情感标签
                    emotion_cn = emotion_match.group(1)
                    clean_sentence = emotion_match.group(2).strip()
                    detected_emotion = reverse_emotion_map.get(emotion_cn)
                
                if not detected_emotion:
                    # 没有情感标签，使用默认
                    detected_emotion = emotion
                    sentence_emotion_label = emotion_map.get(emotion, '平静')
                else:
                    sentence_emotion_label = emotion_map.get(detected_emotion, '平静')
                
                marked_sentence = f"({sentence_emotion_label}){clean_sentence}"

                # 过滤文本用于 TTS（移除 emoji、标点等非文字内容）
                tts_text = filter_text_for_tts(clean_sentence)
                # 如果过滤后为空，使用原始句子
                if not tts_text:
                    tts_text = clean_sentence

                try:
                    tts_client = TTSClient()

                    async def synthesize_async():
                        # TTS 合成时只使用过滤后的纯文本
                        return await tts_client.synthesize(text=tts_text, emotion=detected_emotion)

                    tts_response = asyncio.run(synthesize_async())
                    audio_path = tts_response.audio_path

                    if not audio_path:
                        logger.error(f"TTS 合成失败: {tts_response.error}")
                        return {
                            'index': idx,
                            'text': clean_sentence,
                            'marked_text': marked_sentence,
                            'audio_url': None,
                            'expression_url': None,
                            'emotion': emotion,
                            'success': False,
                            'error': tts_response.error or "TTS 合成失败"
                        }

                    audio_format = Path(audio_path).suffix.lstrip('.')

                    with open(audio_path, 'rb') as f:
                        audio_data = f.read()

                    audio_b64 = base64.b64encode(audio_data).decode('utf-8')
                    audio_filename = f"{unique_id}.{audio_format}"
                    saved_audio_path = out_audio_dir / audio_filename
                    with open(saved_audio_path, 'wb') as f:
                        f.write(audio_data)

                    if os.path.exists(audio_path):
                        os.unlink(audio_path)

                    audio_url = f"/output/{session_id}/audio/{audio_filename}"
                    expression_url = None

                    if fdm_h:
                        try:
                            fdm_resp = requests.post(
                                'http://127.0.0.1:8081/api/fdm/audio2expression',
                                json={'audio_data': audio_b64, 'audio_filename': audio_filename},
                                timeout=60
                            )
                            if fdm_resp.status_code == 200:
                                fdm_result = fdm_resp.json()
                                if fdm_result.get('success') and fdm_result.get('output_file'):
                                    expr_filename = Path(fdm_result['output_file']).name
                                    expr_path = Path(fdm_result['output_file'])
                                    if expr_path.exists():
                                        new_expr_path = out_expr_dir / expr_filename
                                        import shutil
                                        shutil.copy(expr_path, new_expr_path)
                                        if os.path.exists(expr_path):
                                            os.unlink(expr_path)
                                        expression_url = f"/output/{session_id}/expression/{expr_filename}"
                        except Exception as fdm_err:
                            logger.warning(f"FDM 处理失败: {fdm_err}")

                    return {
                        'index': idx,
                        'text': clean_sentence,
                        'marked_text': marked_sentence,
                        'audio_url': audio_url,
                        'audio_data': audio_b64,
                        'audio_format': audio_format,
                        'expression_url': expression_url,
                        'emotion': emotion,
                        'success': True
                    }
                except Exception as e:
                    logger.error(f"TTS 处理失败: {e}")
                    return {
                        'index': idx,
                        'text': clean_sentence,
                        'marked_text': marked_sentence,
                        'audio_url': None,
                        'audio_data': None,
                        'audio_format': None,
                        'expression_url': None,
                        'success': False,
                        'error': str(e)
                    }

            handler.send_response(200)
            handler.send_header('Content-Type', 'text/event-stream')
            handler.send_header('Cache-Control', 'no-cache')
            handler.send_header('Connection', 'keep-alive')
            handler.send_cors_headers()
            handler.end_headers()

            emotion_map = {
                'happy': '开心', 'sad': '悲伤', 'angry': '愤怒',
                'fear': '恐惧', 'surprise': '惊讶', 'disgust': '厌恶', 'neutral': '平静'
            }
            detected_emotion = vision_emotion if vision_emotion else emotion
            
            # 用户文本不要加情感标签
            if user_text:
                handler.wfile.write(f"data: {json.dumps({'type': 'user_text', 'text': user_text}, ensure_ascii=False)}\n\n".encode('utf-8'))
                handler.wfile.flush()

            if vision_emotion:
                handler.wfile.write(f"data: {json.dumps({'type': 'vision_emotion', 'emotion': vision_emotion}, ensure_ascii=False)}\n\n".encode('utf-8'))
                handler.wfile.flush()

            buffer_text = ""
            sentence_buffer = []
            global_idx = 0
            full_llm_text_chunks = []  # 使用列表收集 chunks，最后 join

            # 先发送思考中状态
            handler.wfile.write(f"data: {json.dumps({'type': 'status', 'status': 'thinking'}, ensure_ascii=False)}\n\n".encode('utf-8'))
            handler.wfile.flush()

            # 流式接收并发送内容
            for chunk in client.chat_stream(
                message=user_text,
                system=system_prompt,
                temperature=temperature,
                max_tokens=max_tokens
            ):
                full_llm_text_chunks.append(chunk)
                
                # 实时发送内容给前端
                handler.wfile.write(f"data: {json.dumps({'type': 'text_chunk', 'text': chunk}, ensure_ascii=False)}\n\n".encode('utf-8'))
                handler.wfile.flush()

            # 完整处理并保存
            full_llm_text = ''.join(full_llm_text_chunks)
            complete_text = self._filter_think_content(full_llm_text)
            remaining_text, sentences = accumulate_text(complete_text)
            sentence_buffer.extend(sentences)

            while len(sentence_buffer) >= 2:
                batch = sentence_buffer[:2]
                sentence_buffer = sentence_buffer[2:]

                with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
                    futures = {
                        executor.submit(process_sentence, sent, global_idx + i, fdm_handler, audio_dir, expression_dir, session_id): i
                        for i, sent in enumerate(batch)
                    }
                    results = []
                    for future in concurrent.futures.as_completed(futures):
                        results.append(future.result())
                global_idx += len(batch)
                results.sort(key=lambda x: x['index'])

                for result in results:
                    handler.wfile.write(f"data: {json.dumps({'type': 'sentence', 'index': result['index'], 'text': result['text'], 'marked_text': result.get('marked_text', result['text']), 'emotion': result['emotion'], 'audio_data': result.get('audio_data'), 'audio_format': result.get('audio_format'), 'audio_url': result.get('audio_url'), 'expression_url': result.get('expression_url')}, ensure_ascii=False)}\n\n".encode('utf-8'))
                handler.wfile.flush()

            if sentence_buffer:
                with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
                    futures = {
                        executor.submit(process_sentence, sent, global_idx + i, fdm_handler, audio_dir, expression_dir, session_id): i
                        for i, sent in enumerate(sentence_buffer)
                    }
                    results = []
                    for future in concurrent.futures.as_completed(futures):
                        results.append(future.result())
                results.sort(key=lambda x: x['index'])

                for result in results:
                    handler.wfile.write(f"data: {json.dumps({'type': 'sentence', 'index': result['index'], 'text': result['text'], 'marked_text': result.get('marked_text', result['text']), 'emotion': result['emotion'], 'audio_data': result.get('audio_data'), 'audio_format': result.get('audio_format'), 'audio_url': result.get('audio_url'), 'expression_url': result.get('expression_url')}, ensure_ascii=False)}\n\n".encode('utf-8'))
                handler.wfile.flush()

            messages.append({"role": "assistant", "content": complete_text})
            session_manager.save_session(session_id, messages, config_name)

            handler.wfile.write(b"data: [DONE]\n\n")
            return 0

        except Exception as e:
            logger.error(f"情感对话处理出错: {e}")
            import traceback
            traceback.print_exc()
            error_data = json.dumps({'error': str(e), 'type': 'error'}, ensure_ascii=False)
            try:
                handler.wfile.write(f"data: {error_data}\n\n".encode('utf-8'))
            except:
                pass
            return 0

    def handle_chat_with_history(self, handler: BaseHTTPRequestHandler) -> int:
        """处理语音对话请求 - 接收语音输入，转写为文字后发送给 LLM"""
        import base64
        import tempfile
        import os

        data = self._parse_json_body(handler)
        if data is None:
            return self._send_error(handler, "无效的 JSON 请求体")

        audio_data = data.get('audio')
        if not audio_data:
            return self._send_error(handler, "缺少音频数据")

        audio_filename = data.get('audio_filename', 'voice_input.wav')
        system = data.get('system')
        temperature = data.get('temperature')
        max_tokens = data.get('max_tokens')
        config_name = data.get('config_name')

        try:
            asr_handler = ASRHandler()
            if not asr_handler._ensure_model_loaded():
                return self._send_error(handler, "ASR 模型加载失败", 500)

            audio_bytes = base64.b64decode(audio_data)

            with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f:
                f.write(audio_bytes)
                temp_file = f.name

            try:
                segments, info = asr_handler.model.transcribe(
                    temp_file,
                    beam_size=5
                )
                text = " ".join([segment.text for segment in segments])
                logger.info(f"ASR 识别结果: {text}")

                if not text.strip():
                    return self._send_json_response(handler, {
                        'success': True,
                        'text': '',
                        'message': '未能识别到语音内容'
                    })

            finally:
                if os.path.exists(temp_file):
                    os.unlink(temp_file)

            if config_name:
                config = self.config_manager.get_config(config_name)
                if not config:
                    return self._send_error(handler, f'配置不存在: {config_name}')
            else:
                config = self.config_manager.get_active_config()

            client = LLMClient(config)
            response = client.chat_simple(
                message=text,
                system=system,
                temperature=temperature,
                max_tokens=max_tokens
            )

            result = {
                'success': True,
                'text': text,
                'response': response,
                'model': config.model,
                'config_name': config.name
            }
            return self._send_json_response(handler, result)

        except LLMError as e:
            logger.error(f"LLM 调用失败: {e}")
            return self._send_error(handler, str(e), 500)
        except Exception as e:
            logger.error(f"处理语音对话请求时出错: {e}")
            return self._send_error(handler, f"服务器错误: {str(e)}", 500)

    def handle_stream_chat(self, handler: BaseHTTPRequestHandler) -> int:
        """处理流式对话请求 - LLM回复拆分为短句，TTS和FDM并发处理"""
        import concurrent.futures
        import threading
        import uuid
        from datetime import datetime

        data = self._parse_json_body(handler)
        if data is None:
            return self._send_error(handler, "无效的 JSON 请求体")

        message = data.get('message')
        if not message:
            return self._send_error(handler, "缺少消息内容")

        system = data.get('system')
        temperature = data.get('temperature')
        max_tokens = data.get('max_tokens')
        max_length = data.get('max_length', 150)
        config_name = data.get('config_name')
        emotion = data.get('emotion', 'happy')
        session_id = data.get('session_id')
        qa_id = data.get('qa_id')

        output_dir = Path(__file__).parent.parent / "output"

        # 使用统一的会话管理
        session_data = session_manager.load_session(session_id) if session_id else None
        if not session_data:
            session_id = session_manager.create_session(config_name)
            session_data = session_manager.load_session(session_id)
        
        messages = session_data.get('messages', [])

        if qa_id:
            topic_dir = output_dir / session_id / qa_id
        else:
            qa_id = f"qa_{datetime.now().strftime('%Y%m%d_%H%M%S')}_{uuid.uuid4().hex[:8]}"
            topic_dir = output_dir / session_id / qa_id

        topic_dir.mkdir(parents=True, exist_ok=True)
        audio_dir = topic_dir / "audio"
        expression_dir = topic_dir / "expression"
        audio_dir.mkdir(exist_ok=True)
        expression_dir.mkdir(exist_ok=True)

        try:
            if config_name:
                config = self.config_manager.get_config(config_name)
                if not config:
                    return self._send_error(handler, f'配置不存在: {config_name}')
            else:
                config = self.config_manager.get_active_config()

            client = LLMClient(config)
            
            # 添加用户消息到会话
            messages.append({"role": "user", "content": message})

            def split_sentences(text: str) -> list:
                if not text:
                    return []
                sentences = []
                current = ""
                for char in text:
                    current += char
                    if char in '。！？.!?':
                        s = current.strip()
                        if s:
                            sentences.append(s)
                        current = ""
                if current.strip():
                    sentences.append(current.strip())
                return sentences

            def accumulate_text(buffer: str) -> tuple:
                sentences = split_sentences(buffer)
                if sentences:
                    remaining = buffer[buffer.rfind(sentences[-1]) + len(sentences[-1]):]
                    return remaining, sentences
                return buffer, []

            def process_sentence(sentence: str, idx: int, out_audio_dir: Path, out_expr_dir: Path, sess_id: str, q_id: str) -> dict:
                """处理单个句子：TTS + FDM"""
                import asyncio
                unique_id = f"{q_id}_{idx:04d}"
                import re
                clean_sentence = re.sub(r'<think>[\s\S]*?</think>', '', sentence, flags=re.IGNORECASE).strip()
                # 清理文本格式
                clean_sentence = self._clean_text_format(clean_sentence)
                emotion_map = {
                    'happy': '开心', 'sad': '悲伤', 'angry': '愤怒',
                    'fear': '恐惧', 'surprise': '惊讶', 'disgust': '厌恶', 'neutral': '平静'
                }
                sentence_emotion_label = emotion_map.get(emotion, '平静')
                marked_sentence = f"（{sentence_emotion_label}）{clean_sentence}"
                tts_text = self._filter_text_for_tts(clean_sentence)
                if not tts_text:
                    tts_text = clean_sentence
                # 前端显示：移除 emoji，保留情感标签
                display_text = self._filter_text_for_tts(marked_sentence)
                if not display_text:
                    display_text = marked_sentence
                try:
                    tts_client = TTSClient()

                    async def synthesize_async():
                        return await tts_client.synthesize(text=tts_text, emotion=emotion)

                    tts_response = asyncio.run(synthesize_async())
                    audio_path = tts_response.audio_path

                    if not audio_path:
                        logger.error(f"TTS 合成失败: {tts_response.error}")
                        return {
                            'index': idx,
                            'text': tts_text,
                            'marked_text': display_text,
                            'audio_url': None,
                            'expression_url': None,
                            'success': False,
                            'error': tts_response.error or "TTS 合成失败"
                        }

                    audio_format = Path(audio_path).suffix.lstrip('.')

                    with open(audio_path, 'rb') as f:
                        audio_data = f.read()

                    audio_filename = f"{unique_id}.{audio_format}"
                    saved_audio_path = out_audio_dir / audio_filename
                    with open(saved_audio_path, 'wb') as f:
                        f.write(audio_data)

                    if os.path.exists(audio_path):
                        os.unlink(audio_path)

                    audio_url = f"/output/{session_id}/{q_id}/audio/{audio_filename}"
                    expression_url = None

                    try:
                        audio_b64 = base64.b64encode(audio_data).decode('utf-8')
                        fdm_resp = requests.post(
                            'http://127.0.0.1:8081/api/fdm/audio2expression',
                            json={'audio_data': audio_b64, 'audio_filename': audio_filename},
                            timeout=60
                        )
                        if fdm_resp.status_code == 200:
                            fdm_result = fdm_resp.json()
                            if fdm_result.get('success') and fdm_result.get('output_file'):
                                expr_filename = Path(fdm_result['output_file']).name
                                expr_path = Path(fdm_result['output_file'])
                                if expr_path.exists():
                                    new_expr_path = out_expr_dir / expr_filename
                                    import shutil
                                    shutil.copy(expr_path, new_expr_path)
                                    if os.path.exists(expr_path):
                                        os.unlink(expr_path)
                                    expression_url = f"/output/{session_id}/{q_id}/expression/{expr_filename}"
                    except Exception as fdm_err:
                        logger.warning(f"FDM 处理失败: {fdm_err}")

                    return {
                        'index': idx,
                        'text': clean_sentence,
                        'marked_text': display_text,
                        'audio_url': audio_url,
                        'expression_url': expression_url,
                        'audio_duration': tts_response.duration if tts_response else None,
                        'success': True
                    }
                except Exception as e:
                    logger.error(f"TTS 处理失败: {e}")
                    return {
                        'index': idx,
                        'text': clean_sentence,
                        'marked_text': display_text,
                        'audio_url': None,
                        'expression_url': None,
                        'success': False,
                        'error': str(e)
                    }

            try:
                handler.send_response(200)
                handler.send_header('Content-Type', 'text/event-stream')
                handler.send_header('Cache-Control', 'no-cache')
                handler.send_header('Connection', 'keep-alive')
                handler.send_header('Access-Control-Allow-Origin', '*')
                handler.end_headers()

                if not session_id:
                    session_id = session_manager.create_session(config_name)
                else:
                    session_data = session_manager.load_session(session_id)
                    if not session_data:
                        session_id = session_manager.create_session(config_name)

                session_data = session_manager.load_session(session_id)
                messages = session_data.get('messages', [])
                messages.append({"role": "user", "content": message})

                buffer_text = ""
                sentence_buffer = []
                global_idx = 0
                full_llm_text_chunks = []  # 使用列表收集 chunks，最后 join
                all_results = []  # 收集所有句子结果用于保存

                for chunk in client.chat_stream(
                    message=message,
                    system=system,
                    temperature=temperature,
                    max_tokens=max_tokens
                ):
                    full_llm_text_chunks.append(chunk)

                full_llm_text = ''.join(full_llm_text_chunks)
                complete_text = self._filter_think_content(full_llm_text)
                # 应用最大长度限制
                if len(complete_text) > max_length:
                    # 找到最后一个完整的标点符号进行截断
                    truncate_pos = max_length
                    for i in range(max_length, max(int(max_length * 0.8), 0), -1):
                        if complete_text[i] in '。！？.!?':
                            truncate_pos = i + 1
                            break
                    complete_text = complete_text[:truncate_pos]
                # 清理文本格式
                complete_text = self._clean_text_format(complete_text)
                remaining_text, sentences = accumulate_text(complete_text)
                sentence_buffer.extend(sentences)
                
                # 先计算总句子数，在每个 SSE 事件都发送
                total_sentence_count = len(sentence_buffer)
                
                # 定义相对路径（供两个循环使用）
                relative_topic_path = f"{session_id}/{qa_id}"
                
                while len(sentence_buffer) >= 2:
                    batch = sentence_buffer[:2]
                    sentence_buffer = sentence_buffer[2:]

                    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
                        futures = {
                            executor.submit(process_sentence, sent, global_idx + i, audio_dir, expression_dir, session_id, qa_id): i
                            for i, sent in enumerate(batch)
                        }
                        results = []
                        for future in concurrent.futures.as_completed(futures):
                            results.append(future.result())
                    global_idx += len(batch)
                    results.sort(key=lambda x: x['index'])
                    all_results.extend(results)

                    for i, result in enumerate(results):
                        result['type'] = 'sentence'
                        result['qa_folder'] = relative_topic_path
                        result['total_sentences'] = total_sentence_count
                        result['sentence_index'] = len(all_results) - len(batch) + i
                        handler.wfile.write(f"data: {json.dumps(result, ensure_ascii=False)}\n\n".encode('utf-8'))
                    handler.wfile.flush()

                if sentence_buffer:
                    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
                        futures = {
                            executor.submit(process_sentence, sent, global_idx + i, audio_dir, expression_dir, session_id, qa_id): i
                            for i, sent in enumerate(sentence_buffer)
                        }
                        results = []
                        for future in concurrent.futures.as_completed(futures):
                            results.append(future.result())
                    results.sort(key=lambda x: x['index'])
                    all_results.extend(results)

                    for i, result in enumerate(results):
                        result['type'] = 'sentence'
                        result['qa_folder'] = relative_topic_path
                        result['total_sentences'] = total_sentence_count
                        result['sentence_index'] = len(all_results) - len(results) + i
                        handler.wfile.write(f"data: {json.dumps(result, ensure_ascii=False)}\n\n".encode('utf-8'))
                    handler.wfile.flush()

                # 创建包含音频数据的助手消息
                assistant_msg = {"role": "assistant", "content": complete_text}
                # 保存文件夹路径而不是具体文件，前端按序号播放
                if all_results:
                    assistant_msg['qa_folder'] = f"{session_id}/{qa_id}"
                    assistant_msg['total_sentences'] = len(all_results)
                
                messages.append(assistant_msg)
                session_manager.save_session(session_id, messages, config_name, qa_id)

                # 生成会话名称（根据首条消息，取前8个字加省略号）
                if len(messages) >= 2:
                    session_name = self._generate_session_name(messages)
                    if session_name:
                        session_manager.update_session_name(session_id, session_name)

                handler.wfile.write(f"data: {json.dumps({'type': 'session_id', 'session_id': session_id}, ensure_ascii=False)}\n\n".encode('utf-8'))
                handler.wfile.flush()
                handler.wfile.write(b"data: [DONE]\n\n")
                return 0

            except Exception as e:
                logger.error(f"SSE 流式处理出错: {e}")
                import traceback
                traceback.print_exc()
                error_data = json.dumps({'error': str(e), 'type': 'error'}, ensure_ascii=False)
                handler.wfile.write(f"data: {error_data}\n\n".encode('utf-8'))
                return 0

        except LLMError as e:
            logger.error(f"LLM 调用失败: {e}")
            return self._send_error(handler, str(e), 500)
        except Exception as e:
            logger.error(f"处理流式对话请求时出错: {e}")
            return self._send_error(handler, f"服务器错误: {str(e)}", 500)

    def handle_audio_chat_stream(self, handler: BaseHTTPRequestHandler, asr_handler, fdm_handler) -> int:
        """处理音频输入的流式对话：ASR → LLM → 句子拆分 → TTS+FDM 并发

        Args:
            handler: HTTP 请求处理器
            asr_handler: ASR 处理器
            fdm_handler: FDM 处理器

        Returns:
            发送的字节数
        """
        import tempfile
        import os
        import concurrent.futures
        import uuid
        from datetime import datetime
        from pathlib import Path

        data = self._parse_json_body(handler)
        if data is None:
            return self._send_error(handler, "无效的 JSON 请求体")

        audio_data = data.get('audio')
        if not audio_data:
            return self._send_error(handler, "缺少音频数据")

        temperature = data.get('temperature')
        max_tokens = data.get('max_tokens')
        config_name = data.get('config_name')
        emotion = data.get('emotion', 'happy')
        session_id = data.get('session_id')
        qa_id = data.get('qa_id')

        output_dir = Path(__file__).parent.parent / "output"

        # 使用统一的会话管理
        session_data = session_manager.load_session(session_id) if session_id else None
        if not session_data:
            session_id = session_manager.create_session(config_name)
            session_data = session_manager.load_session(session_id)
        
        messages = session_data.get('messages', [])

        if qa_id:
            topic_dir = output_dir / session_id / qa_id
        else:
            qa_id = f"qa_{datetime.now().strftime('%Y%m%d_%H%M%S')}_{uuid.uuid4().hex[:8]}"
            topic_dir = output_dir / session_id / qa_id

        topic_dir.mkdir(parents=True, exist_ok=True)
        audio_dir = topic_dir / "audio"
        expression_dir = topic_dir / "expression"
        audio_dir.mkdir(exist_ok=True)
        expression_dir.mkdir(exist_ok=True)

        try:
            if not asr_handler._ensure_model_loaded():
                return self._send_error(handler, "ASR 模型加载失败", 500)

            audio_bytes = base64.b64decode(audio_data)

            with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f:
                f.write(audio_bytes)
                temp_file = f.name

            try:
                segments, info = asr_handler.model.transcribe(temp_file, beam_size=5)
                user_text = " ".join([segment.text for segment in segments])
                logger.info(f"ASR 识别结果: {user_text}")

                if not user_text.strip():
                    return self._send_json_response(handler, {
                        'success': True,
                        'text': '',
                        'message': '未能识别到语音内容'
                    })

            finally:
                if os.path.exists(temp_file):
                    os.unlink(temp_file)

            if config_name:
                config = self.config_manager.get_config(config_name)
                if not config:
                    return self._send_error(handler, f'配置不存在: {config_name}')
            else:
                config = self.config_manager.get_active_config()

            client = LLMClient(config)
            
            # 添加用户消息到会话
            messages.append({"role": "user", "content": user_text})

            system_prompt = """你是一个温暖、有同理心的AI情感陪护助手，名字叫小米。

【核心原则】
- 心理健康是健康的重要组成部分，情绪问题可防可治
- 主动求助是负责任的表现，拒绝歧视心理疾病患者
- 回复要简洁温暖，每次回复不要太长，控制在50字以内

【回复风格】
- 使用简体中文
- 语气亲切温暖，像朋友聊天一样
- 多用"我理解"、"我陪着你"、"慢慢来"等共情表达
- 遇到用户表达负面情绪时，先共情再引导
- 不要说教，不要给大段建议，每次只给1-2个简单建议

【禁忌话术】
- 禁止："别难过了"、"开心一点"、"你就是想太多"
- 禁止："这点小事至于吗"、"你太脆弱了"
- 禁止：强迫改变、贴标签的话语

【输出格式】
- 只输出回复内容，不要输出思考过程
- 不要使用think、思考等标签
- 直接输出情感标签和回复内容，如：（开心）我理解你的感受

【回复示例】
用户：我这次考试没考好，心情很差
回复：我理解你的失落感，考试没发挥好真的很让人沮丧。先好好休息一下，别给自己太大压力。

用户：我觉得自己什么都做不好
回复：你能说出这样的话，说明你在反思呢。有时候我们对自己要求太高了，其实你已经做了很多，只是没注意到而已。"""

            def split_sentences(text: str) -> list:
                if not text:
                    return []
                sentences = []
                current = ""
                for char in text:
                    current += char
                    if char in '。！？.!?':
                        s = current.strip()
                        if s:
                            sentences.append(s)
                        current = ""
                if current.strip():
                    sentences.append(current.strip())
                return sentences

            def accumulate_text(buffer: str) -> tuple:
                sentences = split_sentences(buffer)
                if sentences:
                    remaining = buffer[buffer.rfind(sentences[-1]) + len(sentences[-1]):]
                    return remaining, sentences
                return buffer, []

            def process_sentence(sentence: str, idx: int, fdm_h: Any, out_audio_dir: Path, out_expr_dir: Path, sess_id: str, q_id: str) -> dict:
                """处理单个句子：TTS + FDM"""
                import asyncio
                unique_id = f"{q_id}_{idx:04d}"
                import re
                clean_sentence = re.sub(r'<think>[\s\S]*?</think>', '', sentence, flags=re.IGNORECASE).strip()
                emotion_map = {
                    'happy': '开心', 'sad': '悲伤', 'angry': '愤怒',
                    'fear': '恐惧', 'surprise': '惊讶', 'disgust': '厌恶', 'neutral': '平静'
                }
                sentence_emotion_label = emotion_map.get(emotion, '平静')
                marked_sentence = f"（{sentence_emotion_label}）{clean_sentence}"
                tts_text = self._filter_text_for_tts(clean_sentence)
                if not tts_text:
                    tts_text = clean_sentence
                try:
                    tts_client = TTSClient()

                    async def synthesize_async():
                        return await tts_client.synthesize(text=tts_text, emotion=emotion)

                    tts_response = asyncio.run(synthesize_async())
                    audio_path = tts_response.audio_path
                    audio_format = Path(audio_path).suffix.lstrip('.')

                    with open(audio_path, 'rb') as f:
                        audio_data = f.read()

                    audio_filename = f"{unique_id}.{audio_format}"
                    saved_audio_path = out_audio_dir / audio_filename
                    with open(saved_audio_path, 'wb') as f:
                        f.write(audio_data)

                    if os.path.exists(audio_path):
                        os.unlink(audio_path)

                    audio_url = f"/output/{session_id}/{q_id}/audio/{audio_filename}"
                    expression_url = None

                    if fdm_h:
                        try:
                            fdm_resp = requests.post(
                                'http://127.0.0.1:8081/api/fdm/audio2expression',
                                json={'audio_data': base64.b64encode(audio_data).decode('utf-8'), 'audio_filename': audio_filename},
                                timeout=60
                            )
                            if fdm_resp.status_code == 200:
                                fdm_result = fdm_resp.json()
                                if fdm_result.get('success') and fdm_result.get('output_file'):
                                    expr_filename = Path(fdm_result['output_file']).name
                                    expr_path = Path(fdm_result['output_file'])
                                    if expr_path.exists():
                                        new_expr_path = out_expr_dir / expr_filename
                                        import shutil
                                        shutil.copy(expr_path, new_expr_path)
                                        if os.path.exists(expr_path):
                                            os.unlink(expr_path)
                                        expression_url = f"/output/{session_id}/{q_id}/expression/{expr_filename}"
                        except Exception as fdm_err:
                            logger.warning(f"FDM 处理失败: {fdm_err}")

                    return {
                        'index': idx,
                        'text': clean_sentence,
                        'audio_url': audio_url,
                        'expression_url': expression_url,
                        'audio_data': base64.b64encode(audio_data).decode('utf-8'),
                        'audio_format': audio_format,
                        'success': True
                    }
                except Exception as e:
                    logger.error(f"TTS 处理失败: {e}")
                    return {
                        'index': idx,
                        'text': clean_sentence,
                        'audio_url': None,
                        'expression_url': None,
                        'audio_data': None,
                        'audio_format': None,
                        'success': False,
                        'error': str(e)
                    }

            try:
                handler.send_response(200)
                handler.send_header('Content-Type', 'text/event-stream')
                handler.send_header('Cache-Control', 'no-cache')
                handler.send_header('Connection', 'keep-alive')
                handler.send_cors_headers()
                handler.end_headers()

                if not session_id:
                    session_id = session_manager.create_session(config_name)
                else:
                    session_data = session_manager.load_session(session_id)
                    if not session_data:
                        session_id = session_manager.create_session(config_name)

                session_data = session_manager.load_session(session_id)
                messages = session_data.get('messages', [])
                messages.append({"role": "user", "content": user_text})

                buffer_text = ""
                sentence_buffer = []
                global_idx = 0
                full_llm_text_chunks = []  # 使用列表收集 chunks，最后 join

                for chunk in client.chat_stream(
                    message=user_text,
                    system=system_prompt,
                    temperature=temperature,
                    max_tokens=max_tokens
                ):
                    full_llm_text_chunks.append(chunk)

                    buffer_text += chunk

                    buffer_text, new_sentences = accumulate_text(buffer_text)
                    sentence_buffer.extend(new_sentences)

                    while len(sentence_buffer) >= 2:
                        batch = sentence_buffer[:2]
                        sentence_buffer = sentence_buffer[2:]

                        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
                            futures = {
                                executor.submit(process_sentence, sent, global_idx + i, fdm_handler, audio_dir, expression_dir, session_id, qa_id): i
                                for i, sent in enumerate(batch)
                            }
                            results = []
                            for future in concurrent.futures.as_completed(futures):
                                results.append(future.result())
                        global_idx += len(batch)
                        results.sort(key=lambda x: x['index'])

                        for result in results:
                            handler.wfile.write(f"data: {json.dumps(result, ensure_ascii=False)}\n\n".encode('utf-8'))
                        handler.wfile.flush()

                if sentence_buffer:
                    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
                        futures = {
                            executor.submit(process_sentence, sent, global_idx + i, fdm_handler, audio_dir, expression_dir, session_id, qa_id): i
                            for i, sent in enumerate(sentence_buffer)
                        }
                        results = []
                        for future in concurrent.futures.as_completed(futures):
                            results.append(future.result())
                    results.sort(key=lambda x: x['index'])

                    for result in results:
                        handler.wfile.write(f"data: {json.dumps(result, ensure_ascii=False)}\n\n".encode('utf-8'))
                    handler.wfile.flush()

                full_llm_text = ''.join(full_llm_text_chunks)
                complete_text = self._filter_think_content(full_llm_text)
                messages.append({"role": "assistant", "content": complete_text})
                session_manager.save_session(session_id, messages, config_name)

                handler.wfile.write(b"data: [DONE]\n\n")
                return 0

            except Exception as e:
                logger.error(f"SSE 流式处理出错: {e}")
                import traceback
                traceback.print_exc()
                error_data = json.dumps({'error': str(e), 'type': 'error'}, ensure_ascii=False)
                handler.wfile.write(f"data: {error_data}\n\n".encode('utf-8'))
                return 0

        except LLMError as e:
            logger.error(f"LLM 调用失败: {e}")
            return self._send_error(handler, str(e), 500)
        except Exception as e:
            logger.error(f"处理音频流式对话请求时出错: {e}")
            return self._send_error(handler, f"服务器错误: {str(e)}", 500)

    def handle_voice_chat(self, handler: BaseHTTPRequestHandler) -> int:
        """处理语音对话请求 - 接收语音输入，转写为文字后发送给 LLM"""
        import base64
        import tempfile
        import os

        data = self._parse_json_body(handler)
        if data is None:
            return self._send_error(handler, "无效的 JSON 请求体")

        audio_data = data.get('audio')
        if not audio_data:
            return self._send_error(handler, "缺少音频数据")

        audio_filename = data.get('audio_filename', 'voice_input.wav')
        system = data.get('system')
        temperature = data.get('temperature')
        max_tokens = data.get('max_tokens')
        config_name = data.get('config_name')
        session_id = data.get('session_id')

        try:
            from handlers.asr_handler import ASRHandler
            asr_handler = ASRHandler()
            if not asr_handler._ensure_model_loaded():
                return self._send_error(handler, "ASR 模型加载失败", 500)

            audio_bytes = base64.b64decode(audio_data)

            with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f:
                f.write(audio_bytes)
                temp_file = f.name

            try:
                segments, info = asr_handler.model.transcribe(
                    temp_file,
                    beam_size=5
                )
                text = " ".join([segment.text for segment in segments])
                logger.info(f"ASR 识别结果: {text}")

                if not text.strip():
                    return self._send_json_response(handler, {
                        'success': True,
                        'text': '',
                        'message': '未能识别到语音内容'
                    })

            finally:
                if os.path.exists(temp_file):
                    os.unlink(temp_file)

            # 会话管理
            if not session_id:
                # 创建新会话
                session_id = session_manager.create_session(config_name)
            else:
                # 加载现有会话
                session_data = session_manager.load_session(session_id)
                if not session_data:
                    # 会话不存在，创建新会话
                    session_id = session_manager.create_session(config_name)

            # 加载会话历史
            session_data = session_manager.load_session(session_id)
            messages = session_data.get('messages', [])

            # 添加新消息
            messages.append({"role": "user", "content": text})

            # 转换为 LLM 消息格式
            llm_messages = []
            for msg in messages:
                llm_messages.append(LLMMessage(role=msg['role'], content=msg['content']))

            if config_name:
                config = self.config_manager.get_config(config_name)
                if not config:
                    return self._send_error(handler, f'配置不存在: {config_name}')
            else:
                config = self.config_manager.get_active_config()

            client = LLMClient(config)
            response = client.chat_with_history(
                messages=llm_messages,
                system=system,
                temperature=temperature,
                max_tokens=max_tokens
            )

            # 添加助手回复到历史
            messages.append({"role": "assistant", "content": response})

            # 保存会话
            session_manager.save_session(session_id, messages, config_name)

            result = {
                'success': True,
                'text': text,
                'response': response,
                'model': config.model,
                'config_name': config.name,
                'session_id': session_id
            }
            return self._send_json_response(handler, result)

        except LLMError as e:
            logger.error(f"LLM 调用失败: {e}")
            return self._send_error(handler, str(e), 500)
        except Exception as e:
            logger.error(f"处理语音对话请求时出错: {e}")
            import traceback
            traceback.print_exc()
            return self._send_error(handler, f"服务器错误: {str(e)}", 500)

    def handle_test_config(self, handler: BaseHTTPRequestHandler) -> int:
        """测试 LLM 配置是否可用"""
        data = self._parse_json_body(handler)
        if data is None:
            return self._send_error(handler, "无效的 JSON 请求体")
        
        # 验证必填字段
        required_fields = ['api_key', 'base_url', 'model']
        for field in required_fields:
            if field not in data or not data[field]:
                return self._send_error(handler, f"缺少必填字段: {field}")
        
        # 创建临时配置进行测试
        from core.config.llm import LLMConfig
        test_config = LLMConfig(
            name=data.get('name', 'test-config'),
            api_key=data['api_key'],
            base_url=data['base_url'],
            model=data['model'],
            temperature=data.get('temperature', 0.7),
            max_tokens=data.get('max_tokens', 100),
            timeout=data.get('timeout', 30)
        )
        
        try:
            # 创建客户端并测试连接
            client = LLMClient(test_config)
            
            # 发送一个简单的测试消息
            response = client.chat_simple(
                message="你好，这是一个测试消息。请回复'测试成功'。",
                system="你是一个测试助手，请简洁回复。",
                temperature=0.7,
                max_tokens=50
            )
            
            # 测试成功
            result = {
                'success': True,
                'message': f"连接成功！模型: {test_config.model}",
                'response': response[:100] if len(response) > 100 else response
            }
            logger.info(f"配置测试成功: {test_config.model}")
            return self._send_json_response(handler, result)
            
        except LLMError as e:
            logger.error(f"配置测试失败: {e}")
            return self._send_json_response(handler, {
                'success': False,
                'error': f"连接测试失败: {str(e)}"
            }, 200)
        except Exception as e:
            logger.error(f"配置测试出错: {e}")
            return self._send_json_response(handler, {
                'success': False,
                'error': f"测试出错: {str(e)}"
            }, 200)
    
    def _handle_stream_chat(self, handler: BaseHTTPRequestHandler,
                           client: LLMClient, message: str,
                           system: Optional[str],
                           temperature: Optional[float],
                           max_tokens: Optional[int],
                           session_id: str,
                           messages: List[Dict[str, Any]]) -> int:
        """处理流式对话"""
        try:
            handler.send_response(200)
            handler.send_header('Content-Type', 'text/event-stream')
            handler.send_header('Cache-Control', 'no-cache')
            handler.send_header('Connection', 'keep-alive')
            handler.send_cors_headers()
            handler.end_headers()

            # 流式响应
            full_response = ""
            for chunk in client.chat_stream(
                message=message,
                system=system,
                temperature=temperature,
                max_tokens=max_tokens
            ):
                data = json.dumps({'content': chunk}, ensure_ascii=False)
                handler.wfile.write(f"data: {data}\n\n".encode('utf-8'))
                handler.wfile.flush()
                full_response += chunk

            # 保存完整响应到会话
            messages.append({"role": "assistant", "content": full_response})
            session_manager.save_session(session_id, messages)

            handler.wfile.write(b"data: [DONE]\n\n")
            return 0

        except Exception as e:
            logger.error(f"流式响应出错: {e}")
            error_data = json.dumps({'error': str(e)}, ensure_ascii=False)
            handler.wfile.write(f"data: {error_data}\n\n".encode('utf-8'))
            return 0
    
    def handle_chat_with_history(self, handler: BaseHTTPRequestHandler) -> int:
        """处理带历史记录的对话"""
        data = self._parse_json_body(handler)
        if data is None:
            return self._send_error(handler, "无效的 JSON 请求体")
        
        messages_data = data.get('messages', [])
        if not messages_data:
            return self._send_error(handler, "缺少消息列表")
        
        # 转换消息格式
        messages = []
        for msg in messages_data:
            if 'role' not in msg or 'content' not in msg:
                return self._send_error(handler, "消息格式错误")
            messages.append(LLMMessage(
                role=msg['role'],
                content=msg['content']
            ))
        
        system = data.get('system')
        temperature = data.get('temperature')
        max_tokens = data.get('max_tokens')
        config_name = data.get('config_name')
        
        try:
            # 获取配置
            if config_name:
                config = self.config_manager.get_config(config_name)
                if not config:
                    return self._send_error(handler, f'配置不存在: {config_name}')
            else:
                config = self.config_manager.get_active_config()
            
            # 创建客户端并发送请求
            client = LLMClient(config)
            response = client.chat(
                messages=messages,
                system=system,
                temperature=temperature,
                max_tokens=max_tokens
            )
            
            result = {
                'success': True,
                'response': response.content,
                'model': response.model,
                'usage': response.usage,
                'finish_reason': response.finish_reason,
                'config_name': config.name
            }
            return self._send_json_response(handler, result)
            
        except LLMError as e:
            logger.error(f"LLM 调用失败: {e}")
            return self._send_error(handler, str(e), 500)
        except Exception as e:
            logger.error(f"处理对话请求时出错: {e}")
            return self._send_error(handler, f"服务器错误: {str(e)}", 500)
