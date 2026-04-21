"""核心模块 - 统一导出所有核心功能"""

# 基础配置
from .config.base import SCRIPT_DIR, ASSETS_DIR, VRM_DIR

# 工具模块
from .utils.logger import logger, ColorCodes, get_logger
from .utils.terminal_ui import terminal_ui, TerminalUI, get_terminal_ui
from .utils.metrics import request_tracker, performance_monitor, get_request_tracker, get_performance_monitor

# LLM 模块
from .config.llm import (
    LLMConfig, 
    LLMConfigManager,
    get_llm_config_manager, 
    get_active_llm_config
)
from .clients.llm import (
    LLMClient,
    LLMMessage,
    LLMResponse,
    LLMError,
)

# TTS 模块
from .config.tts import (
    TTSConfig,
    TTSConfigManager,
    get_tts_config_manager,
    get_active_tts_config,
    EMOTION_PRESETS,
    AVAILABLE_VOICES
)
from .clients.tts import (
    TTSClient,
    TTSResponse,
    TTSError,
)

# Vision 模块
from .config.vision import (
    VisionConfig,
    VisionConfigManager,
    get_vision_config_manager,
    get_active_vision_config,
    EMOTION_TYPES,
    EMOTION_CHINESE,
    DETECTOR_BACKENDS
)
from .clients.vision import (
    VisionClient,
    EmotionResult,
    VisionAnalysisResult,
    VisionError,
)

__all__ = [
    # 基础配置
    'SCRIPT_DIR', 'ASSETS_DIR', 'VRM_DIR',
    # 工具
    'logger', 'ColorCodes', 'get_logger',
    'terminal_ui', 'TerminalUI', 'get_terminal_ui',
    'request_tracker', 'performance_monitor', 'get_request_tracker', 'get_performance_monitor',
    # LLM
    'LLMConfig', 'LLMConfigManager', 'get_llm_config_manager', 'get_active_llm_config',
    'LLMClient', 'LLMMessage', 'LLMResponse', 'LLMError',
    # TTS
    'TTSConfig', 'TTSConfigManager', 'get_tts_config_manager', 'get_active_tts_config',
    'EMOTION_PRESETS', 'AVAILABLE_VOICES',
    'TTSClient', 'TTSResponse', 'TTSError',
    # Vision
    'VisionConfig', 'VisionConfigManager', 'get_vision_config_manager', 'get_active_vision_config',
    'EMOTION_TYPES', 'EMOTION_CHINESE', 'DETECTOR_BACKENDS',
    'VisionClient', 'EmotionResult', 'VisionAnalysisResult', 'VisionError',
]
