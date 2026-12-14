"""配置模块 - 统一管理所有配置"""
from .llm import LLMConfig, LLMConfigManager, get_llm_config_manager, get_active_llm_config
from .tts import TTSConfig, TTSConfigManager, get_tts_config_manager, get_active_tts_config
from .vision import VisionConfig, VisionConfigManager, get_vision_config_manager, get_active_vision_config
from .base import SCRIPT_DIR, ASSETS_DIR, VRM_DIR

__all__ = [
    # LLM
    'LLMConfig', 'LLMConfigManager', 'get_llm_config_manager', 'get_active_llm_config',
    # TTS
    'TTSConfig', 'TTSConfigManager', 'get_tts_config_manager', 'get_active_tts_config',
    # Vision
    'VisionConfig', 'VisionConfigManager', 'get_vision_config_manager', 'get_active_vision_config',
    # Base
    'SCRIPT_DIR', 'ASSETS_DIR', 'VRM_DIR',
]
