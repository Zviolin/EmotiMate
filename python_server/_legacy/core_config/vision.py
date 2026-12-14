"""视觉情感配置模块 - 管理视觉情感识别配置"""
import os
import json
import logging
from typing import Dict, Optional, Any, List
from dataclasses import dataclass, asdict
from pathlib import Path

logger = logging.getLogger(__name__)


@dataclass
class VisionConfig:
    """视觉情感配置数据类"""
    name: str
    detector_backend: str = "opencv"
    skip_frames: int = 2
    buffer_size: int = 5
    required_persistence: int = 3
    confidence_threshold: float = 35.0
    enable_enhancement: bool = True
    asr: Optional[Dict[str, Any]] = None
    emotion_summary: Optional[Dict[str, Any]] = None

    def get(self, key: str, default: Any = None) -> Any:
        """支持字典风格的访问方式"""
        if hasattr(self, key):
            return getattr(self, key)
        return default


EMOTION_TYPES = ["neutral", "happy", "sad", "angry", "fear", "disgust", "surprise"]

EMOTION_CHINESE = {
    "neutral": "中性", "happy": "开心", "sad": "悲伤", "angry": "愤怒",
    "fear": "恐惧", "disgust": "厌恶", "surprise": "惊讶",
}

DETECTOR_BACKENDS = ["opencv", "ssd", "dlib", "mtcnn", "retinaface", "mediapipe"]


class VisionConfigManager:
    """视觉情感配置管理器"""
    
    def __init__(self, config_file: str = "config/vision_config.json"):
        self.config_file = Path(config_file)
        self.configs: Dict[str, VisionConfig] = {}
        self.active_config_name: str = "default"
        self._ensure_config_dir()
        self._load_configs()
    
    def _ensure_config_dir(self):
        self.config_file.parent.mkdir(parents=True, exist_ok=True)
    
    def _load_configs(self):
        logger.info(f"正在加载视觉情感配置，配置文件路径: {self.config_file}")
        if self.config_file.exists():
            try:
                with open(self.config_file, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                    self.active_config_name = data.get('active', 'default')
                    config_count = 0
                    for name, config_data in data.get('configs', {}).items():
                        asr_data = config_data.pop('asr', None)
                        emotion_summary_data = config_data.pop('emotion_summary', None)
                        config = VisionConfig(**config_data)
                        config.asr = asr_data
                        config.emotion_summary = emotion_summary_data
                        self.configs[name] = config
                        config_count += 1
                        logger.info(f"已加载视觉情感配置: {name}")
                    logger.info(f"当前活动视觉情感配置: {self.active_config_name}")
                    logger.info(f"成功加载 {config_count} 个视觉情感配置")
            except Exception as e:
                logger.error(f"加载视觉情感配置失败: {e}")

        if 'default' not in self.configs:
            logger.info("创建默认视觉情感配置")
            self.configs['default'] = VisionConfig(
                name='default', detector_backend='opencv', skip_frames=2,
                buffer_size=5, required_persistence=3,
                confidence_threshold=35.0, enable_enhancement=True
            )
            self._save_configs()
    
    def _save_configs(self):
        try:
            data = {
                'active': self.active_config_name,
                'configs': {name: asdict(config) for name, config in self.configs.items()}
            }
            with open(self.config_file, 'w', encoding='utf-8') as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
            logger.info(f"视觉情感配置已保存到: {self.config_file}")
        except Exception as e:
            logger.error(f"保存视觉情感配置失败: {e}")
    
    def get_config(self, name: str) -> Optional[VisionConfig]:
        return self.configs.get(name)
    
    def get_active_config(self) -> VisionConfig:
        config = self.configs.get(self.active_config_name)
        if config is None:
            config = self.configs.get('default', VisionConfig(name='default'))
        return config
    
    def set_active_config(self, name: str) -> bool:
        if name in self.configs:
            self.active_config_name = name
            self._save_configs()
            return True
        return False
    
    def add_config(self, config: VisionConfig) -> bool:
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
        """列出所有配置"""
        return {
            name: {
                'detector_backend': config.detector_backend,
                'skip_frames': config.skip_frames,
                'buffer_size': config.buffer_size,
                'required_persistence': config.required_persistence,
                'confidence_threshold': config.confidence_threshold,
                'enable_enhancement': config.enable_enhancement,
                'is_active': name == self.active_config_name
            }
            for name, config in self.configs.items()
        }
    
    def get_all_configs(self) -> Dict[str, VisionConfig]:
        """获取所有配置"""
        return self.configs.copy()
    
    def get_emotion_types(self) -> List[str]:
        return EMOTION_TYPES
    
    def get_emotion_chinese(self) -> Dict[str, str]:
        return EMOTION_CHINESE
    
    def get_detector_backends(self) -> List[str]:
        return DETECTOR_BACKENDS


_config_manager: Optional[VisionConfigManager] = None


def get_vision_config_manager() -> VisionConfigManager:
    global _config_manager
    if _config_manager is None:
        _config_manager = VisionConfigManager()
    return _config_manager


def get_active_vision_config() -> VisionConfig:
    return get_vision_config_manager().get_active_config()
