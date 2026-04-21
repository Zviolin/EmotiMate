"""TTS 配置模块 - 管理语音合成配置"""
import os
import json
import logging
from typing import Dict, Optional, Any
from dataclasses import dataclass, asdict
from pathlib import Path

logger = logging.getLogger(__name__)


@dataclass
class TTSConfig:
    """TTS 配置数据类"""
    name: str  # 配置名称
    voice: str = "zh-CN-XiaoxiaoNeural"  # 默认温柔女声
    rate: str = "+0%"  # 语速
    pitch: str = "+0Hz"  # 音调
    volume: str = "+0%"  # 音量
    emotion: str = "neutral"  # 情感
    output_dir: str = ""  # 输出目录，为空则使用临时目录


# 12 种情感配置
EMOTION_PRESETS: Dict[str, Dict[str, str]] = {
    "neutral": {"name": "中性", "desc": "平静、自然", "params": {"rate": "+0%", "pitch": "+0Hz", "volume": "+0%"}},
    "happy": {"name": "开心", "desc": "快乐、喜悦", "params": {"rate": "+15%", "pitch": "+10Hz", "volume": "+10%"}},
    "sad": {"name": "悲伤", "desc": "难过、低落", "params": {"rate": "-15%", "pitch": "-10Hz", "volume": "-10%"}},
    "angry": {"name": "生气", "desc": "愤怒、不满", "params": {"rate": "+20%", "pitch": "+15Hz", "volume": "+20%"}},
    "gentle": {"name": "温柔", "desc": "温和、关怀", "params": {"rate": "-10%", "pitch": "+5Hz", "volume": "-10%"}},
    "caring": {"name": "关心", "desc": "关怀、体贴", "params": {"rate": "-8%", "pitch": "+8Hz", "volume": "-5%"}},
    "encouraging": {"name": "鼓励", "desc": "激励、支持", "params": {"rate": "+10%", "pitch": "+15Hz", "volume": "+15%"}},
    "comforting": {"name": "安慰", "desc": "抚慰、同情", "params": {"rate": "-12%", "pitch": "+3Hz", "volume": "-8%"}},
    "excited": {"name": "兴奋", "desc": "激动、振奋", "params": {"rate": "+25%", "pitch": "+20Hz", "volume": "+15%"}},
    "calm": {"name": "平静", "desc": "安宁、放松", "params": {"rate": "-20%", "pitch": "-5Hz", "volume": "-15%"}},
    "warm": {"name": "温暖", "desc": "温馨、亲切", "params": {"rate": "-5%", "pitch": "+8Hz", "volume": "+0%"}},
    "serious": {"name": "严肃", "desc": "认真、郑重", "params": {"rate": "-10%", "pitch": "-8Hz", "volume": "+5%"}},
}

AVAILABLE_VOICES = [
    "zh-CN-XiaoxiaoNeural", "zh-CN-XiaoyiNeural", "zh-CN-YunjianNeural",
    "zh-CN-YunxiNeural", "zh-CN-YunxiaNeural", "zh-CN-YunyangNeural",
    "zh-CN-liaoning-XiaobeiNeural", "zh-CN-shaanxi-XiaoniNeural",
]


class TTSConfigManager:
    """TTS 配置管理器"""

    def __init__(self, config_file: str = None):
        if config_file is None:
            current_file = Path(__file__).resolve()
            python_server_dir = current_file.parent.parent.parent
            config_dir = python_server_dir / "config"
            config_file = config_dir / "tts_config.json"
        else:
            config_file = Path(config_file)
        self.config_file = config_file
        self.configs: Dict[str, TTSConfig] = {}
        self.active_config_name: str = "default"
        self._ensure_config_dir()
        self._load_configs()
    
    def _ensure_config_dir(self):
        """确保配置目录存在"""
        self.config_file.parent.mkdir(parents=True, exist_ok=True)
    
    def _load_configs(self):
        """从文件加载配置"""
        logger.info(f"正在加载 TTS 配置，配置文件路径: {self.config_file}")
        if self.config_file.exists():
            try:
                with open(self.config_file, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                    self.active_config_name = data.get('active', 'default')
                    config_count = 0
                    for name, config_data in data.get('configs', {}).items():
                        self.configs[name] = TTSConfig(**config_data)
                        config_count += 1
                        logger.info(f"已加载 TTS 配置: {name}")
                    logger.info(f"当前活动 TTS 配置: {self.active_config_name}")
                    logger.info(f"成功加载 {config_count} 个 TTS 配置")
            except Exception as e:
                logger.error(f"加载 TTS 配置失败: {e}")
        
        if 'default' not in self.configs:
            logger.info("创建默认 TTS 配置")
            self.configs['default'] = TTSConfig(name='default', voice='zh-CN-XiaoxiaoNeural', emotion='neutral')
            self._save_configs()
    
    def _save_configs(self):
        """保存配置到文件"""
        try:
            data = {
                'active': self.active_config_name,
                'configs': {name: asdict(config) for name, config in self.configs.items()}
            }
            with open(self.config_file, 'w', encoding='utf-8') as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
            logger.info(f"TTS 配置已保存到: {self.config_file}")
        except Exception as e:
            logger.error(f"保存 TTS 配置失败: {e}")
    
    def get_config(self, name: str) -> Optional[TTSConfig]:
        return self.configs.get(name)
    
    def get_active_config(self) -> TTSConfig:
        config = self.configs.get(self.active_config_name)
        if config is None:
            config = self.configs.get('default', TTSConfig(name='default'))
        return config
    
    def set_active_config(self, name: str) -> bool:
        if name in self.configs:
            self.active_config_name = name
            self._save_configs()
            return True
        return False
    
    def add_config(self, config: TTSConfig) -> bool:
        self.configs[config.name] = config
        self._save_configs()
        return True
    
    def delete_config(self, name: str) -> bool:
        if name in self.configs and name != 'default':
            del self.configs[name]
            if self.active_config_name == name:
                self.active_config_name = 'default'
            self._save_configs()
            return True
        return False
    
    def list_configs(self) -> Dict[str, Dict[str, Any]]:
        return {
            name: {
                'voice': config.voice, 'emotion': config.emotion, 'rate': config.rate,
                'pitch': config.pitch, 'volume': config.volume,
                'is_active': name == self.active_config_name
            }
            for name, config in self.configs.items()
        }
    
    def get_emotion_presets(self) -> Dict[str, Dict[str, str]]:
        return EMOTION_PRESETS
    
    def get_available_voices(self) -> list:
        return AVAILABLE_VOICES


_config_manager: Optional[TTSConfigManager] = None


def get_tts_config_manager() -> TTSConfigManager:
    global _config_manager
    if _config_manager is None:
        _config_manager = TTSConfigManager()
    return _config_manager


def get_active_tts_config() -> TTSConfig:
    return get_tts_config_manager().get_active_config()
