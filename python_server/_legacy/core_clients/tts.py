"""TTS 客户端模块 - 调用 Edge TTS 进行语音合成"""
import asyncio
import edge_tts
import os
import uuid
from typing import Optional, Dict, Any
from dataclasses import dataclass
from pathlib import Path

from core.config.tts import TTSConfig, EMOTION_PRESETS, get_active_tts_config
from core.utils.logger import logger


@dataclass
class TTSResponse:
    """TTS 响应"""
    success: bool
    audio_path: Optional[str] = None
    text: str = ""
    emotion: str = "neutral"
    voice: str = ""
    duration: Optional[float] = None
    error: Optional[str] = None


class TTSError(Exception):
    """TTS 错误"""
    pass


class TTSClient:
    """TTS 客户端"""
    
    def __init__(self, config: Optional[TTSConfig] = None):
        self.config = config or get_active_tts_config()
    
    def _get_emotion_params(self, emotion: str) -> Dict[str, str]:
        """获取情感参数"""
        if emotion in EMOTION_PRESETS:
            return EMOTION_PRESETS[emotion]["params"]
        return EMOTION_PRESETS["neutral"]["params"]
    
    async def synthesize(
        self,
        text: str,
        emotion: Optional[str] = None,
        voice: Optional[str] = None,
        output_filename: Optional[str] = None
    ) -> TTSResponse:
        """
        合成语音
        
        Args:
            text: 要合成的文本
            emotion: 情感类型，默认使用配置中的情感
            voice: 语音类型，默认使用配置中的语音
            output_filename: 输出文件名，默认自动生成
            
        Returns:
            TTSResponse: 合成结果
        """
        if not text or not text.strip():
            return TTSResponse(
                success=False,
                error="文本不能为空",
                text=text
            )
        
        # 使用指定参数或配置默认值
        emotion = emotion or self.config.emotion
        voice = voice or self.config.voice

        emotion_params = self._get_emotion_params(emotion)

        if self.config.output_dir:
            output_dir = Path(self.config.output_dir)
            if not output_dir.is_absolute():
                server_dir = Path(__file__).parent.parent.parent
                output_dir = server_dir / output_dir
            os.makedirs(output_dir, exist_ok=True)
            filename = output_filename or f"tts_{uuid.uuid4().hex[:12]}.mp3"
            output_path = str(output_dir / filename)
        else:
            import tempfile
            with tempfile.NamedTemporaryFile(suffix='.mp3', delete=False) as f:
                output_path = f.name
        
        try:
            logger.info(f"开始语音合成: 文本长度={len(text)}, 情感={emotion}, 语音={voice}")
            
            communicate = edge_tts.Communicate(
                text,
                voice,
                rate=emotion_params.get("rate", "+0%"),
                pitch=emotion_params.get("pitch", "+0Hz"),
                volume=emotion_params.get("volume", "+0%")
            )
            
            await communicate.save(output_path)
            
            duration = self._estimate_duration(text)
            
            logger.info(f"语音合成成功: {output_path}")
            
            return TTSResponse(
                success=True,
                audio_path=output_path,
                text=text,
                emotion=emotion,
                voice=voice,
                duration=duration
            )
            
        except Exception as e:
            logger.error(f"语音合成失败: {e}")
            return TTSResponse(
                success=False,
                error=str(e),
                text=text,
                emotion=emotion,
                voice=voice
            )
    
    def _estimate_duration(self, text: str) -> float:
        """估算音频时长（秒）"""
        # 中文字符约 0.3 秒/字，英文约 0.1 秒/字符
        import re
        chinese_chars = len(re.findall(r'[\u4e00-\u9fff]', text))
        other_chars = len(text) - chinese_chars
        return chinese_chars * 0.3 + other_chars * 0.1
    
    async def synthesize_with_auto_emotion(self, text: str) -> TTSResponse:
        """
        自动检测情感并合成语音
        
        Args:
            text: 要合成的文本
            
        Returns:
            TTSResponse: 合成结果
        """
        emotion = self._detect_emotion(text)
        logger.info(f"自动检测情感: {emotion}")
        return await self.synthesize(text, emotion=emotion)
    
    def _detect_emotion(self, text: str) -> str:
        """
        自动检测文本情感
        
        Args:
            text: 输入文本
            
        Returns:
            str: 检测到的情感类型
        """
        # 情感关键词映射
        emotion_keywords = {
            "happy": ["开心", "高兴", "快乐", "好", "棒", "美", "爽", "哈哈", "嘻嘻", "太好了"],
            "sad": ["难过", "伤心", "悲伤", "累", "苦", "痛", "唉", "呜呜", "失望"],
            "angry": ["生气", "愤怒", "讨厌", "烦", "滚", "恨", "气死"],
            "gentle": ["温柔", "轻", "慢", "柔", "暖", "亲爱的"],
            "caring": ["关心", "照顾", "注意", "记得", "保重", "小心"],
            "encouraging": ["加油", "努力", "坚持", "相信", "一定", "能行", "你可以"],
            "comforting": ["安慰", "别哭", "没事", "理解", "陪伴", "别担心"],
            "excited": ["太棒了", "激动", "兴奋", "哇", "太厉害了", "Amazing"],
            "calm": ["平静", "安静", "放松", "慢慢", "别急", "深呼吸"],
            "warm": ["温暖", "温馨", "亲切", "贴心", "感动", "谢谢"],
            "serious": ["重要", "严肃", "认真", "注意", "警告", "必须"],
        }
        
        # 检测情感
        scores = {}
        for emotion, keywords in emotion_keywords.items():
            score = sum(1 for kw in keywords if kw in text)
            if score > 0:
                scores[emotion] = score
        
        # 返回得分最高的情感
        if scores:
            return max(scores, key=scores.get)
        else:
            return "neutral"


# 便捷函数
async def synthesize_speech(
    text: str,
    emotion: Optional[str] = None,
    voice: Optional[str] = None,
    config: Optional[TTSConfig] = None
) -> TTSResponse:
    """
    便捷函数：合成语音
    
    Args:
        text: 要合成的文本
        emotion: 情感类型
        voice: 语音类型
        config: TTS 配置
        
    Returns:
        TTSResponse: 合成结果
    """
    client = TTSClient(config)
    return await client.synthesize(text, emotion=emotion, voice=voice)


async def synthesize_with_auto_emotion(text: str, config: Optional[TTSConfig] = None) -> TTSResponse:
    """
    便捷函数：自动检测情感并合成语音
    
    Args:
        text: 要合成的文本
        config: TTS 配置
        
    Returns:
        TTSResponse: 合成结果
    """
    client = TTSClient(config)
    return await client.synthesize_with_auto_emotion(text)
