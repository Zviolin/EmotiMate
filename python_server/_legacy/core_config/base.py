"""基础配置类模块"""
import json
import os
import logging
from pathlib import Path
from typing import Dict, Any, Optional

logger = logging.getLogger(__name__)

# 获取 python_server 目录路径
SCRIPT_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

ASSETS_DIR = os.path.join(SCRIPT_DIR, 'assets')
VRM_DIR = os.path.join(ASSETS_DIR, 'VRM')
OUTPUT_DIR = os.path.join(SCRIPT_DIR, 'output')

os.makedirs(ASSETS_DIR, exist_ok=True)
os.makedirs(VRM_DIR, exist_ok=True)
os.makedirs(OUTPUT_DIR, exist_ok=True)
os.makedirs(os.path.join(OUTPUT_DIR, 'expression'), exist_ok=True)
os.makedirs(os.path.join(OUTPUT_DIR, 'audio'), exist_ok=True)


class BaseConfig:
    """配置基类，提供通用的配置加载和保存功能"""

    def __init__(self, config_dir: str = "config", config_name: str = "base_config"):
        """
        初始化基础配置

        Args:
            config_dir: 配置文件目录
            config_name: 配置文件名（不含扩展名）
        """
        self._config_dir = Path(config_dir)
        self._config_name = config_name
        self._config_file = self._config_dir / f"{config_name}.json"
        self._config: Dict[str, Any] = {}
        self._ensure_config_dir()
        self._load_config()

    def _ensure_config_dir(self):
        """确保配置目录存在"""
        self._config_dir.mkdir(parents=True, exist_ok=True)

    def _default_config(self) -> Dict[str, Any]:
        """
        获取默认配置，子类需要重写此方法

        Returns:
            Dict[str, Any]: 默认配置字典
        """
        return {}

    def _load_config(self):
        """从文件加载配置，如果文件不存在则使用默认配置"""
        if self._config_file.exists():
            try:
                with open(self._config_file, 'r', encoding='utf-8') as f:
                    self._config = json.load(f)
                logger.info(f"已加载配置: {self._config_file}")
            except Exception as e:
                logger.error(f"加载配置文件失败: {e}，使用默认配置")
                self._config = self._default_config()
        else:
            logger.info(f"配置文件不存在，使用默认配置: {self._config_file}")
            self._config = self._default_config()
            self._save_config()

    def _save_config(self):
        """保存配置到文件"""
        try:
            with open(self._config_file, 'w', encoding='utf-8') as f:
                json.dump(self._config, f, ensure_ascii=False, indent=2)
            logger.info(f"配置已保存: {self._config_file}")
        except Exception as e:
            logger.error(f"保存配置文件失败: {e}")

    def get(self, key: str, default: Any = None) -> Any:
        """
        获取配置值

        Args:
            key: 配置键，支持点号分隔的嵌套键（如 "server.port"）
            default: 默认值

        Returns:
            配置值或默认值
        """
        keys = key.split('.')
        value = self._config
        for k in keys:
            if isinstance(value, dict) and k in value:
                value = value[k]
            else:
                return default
        return value

    def set(self, key: str, value: Any):
        """
        设置配置值

        Args:
            key: 配置键，支持点号分隔的嵌套键
            value: 配置值
        """
        keys = key.split('.')
        config = self._config
        for k in keys[:-1]:
            if k not in config:
                config[k] = {}
            config = config[k]
        config[keys[-1]] = value
        self._save_config()

    def update(self, data: Dict[str, Any]):
        """
        批量更新配置

        Args:
            data: 要更新的配置数据
        """
        self._config.update(data)
        self._save_config()

    def to_dict(self) -> Dict[str, Any]:
        """获取所有配置"""
        return self._config.copy()
