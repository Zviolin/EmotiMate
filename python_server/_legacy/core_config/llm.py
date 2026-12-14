"""LLM 配置模块 - 管理 LLM API 配置"""
import os
import json
import logging
from typing import Dict, Optional, Any
from dataclasses import dataclass, asdict
from pathlib import Path

logger = logging.getLogger(__name__)


@dataclass
class LLMConfig:
    """LLM 配置数据类"""
    name: str  # 配置名称
    api_key: str
    base_url: str
    model: str
    temperature: float = 0.7
    max_tokens: int = 1000
    timeout: int = 30
    
    def to_dict(self) -> Dict[str, Any]:
        """转换为字典"""
        return asdict(self)
    
    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> 'LLMConfig':
        """从字典创建"""
        return cls(**data)


class LLMConfigManager:
    """LLM 配置管理器"""
    
    # 支持的模型列表
    SUPPORTED_MODELS = {
        "MiniMax-M2.7": "文本生成、深度思考（推荐）",
        "MiniMax-M2.5": "文本生成、深度思考",
        "MiniMax-M2.7-highspeed": "高速版本，效果相同但推理更快",
        "MiniMax-M2.5-highspeed": "高速版本"
    }
    
    def __init__(self, config_dir: Optional[str] = None):
        """
        初始化配置管理器
        
        Args:
            config_dir: 配置文件目录，默认为 python_server 目录下的 config
        """
        if config_dir is None:
            # 获取 python_server 目录
            current_file = Path(__file__).resolve()
            python_server_dir = current_file.parent.parent.parent  # config -> core -> python_server
            config_dir = python_server_dir / "config"
        
        self.config_dir = Path(config_dir)
        self.config_dir.mkdir(parents=True, exist_ok=True)
        
        self.config_file = self.config_dir / "llm_config.json"
        self._configs: Dict[str, LLMConfig] = {}
        self._active_config_name: Optional[str] = None
        
        # 加载配置
        self._load_configs()
    
    def _load_configs(self):
        """从文件加载配置"""
        logger.info(f"正在加载 LLM 配置，配置文件路径: {self.config_file}")
        
        # 如果存在配置文件，加载所有配置
        if self.config_file.exists():
            try:
                with open(self.config_file, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                
                # 加载所有配置
                config_count = 0
                for name, config_data in data.get('configs', {}).items():
                    self._configs[name] = LLMConfig.from_dict(config_data)
                    config_count += 1
                    logger.info(f"已加载配置: {name}")
                
                # 设置活动配置
                active_name = data.get('active_config')
                if active_name and active_name in self._configs:
                    self._active_config_name = active_name
                    logger.info(f"当前活动配置: {active_name}")
                elif self._configs:
                    # 如果没有活动配置或活动配置不存在，使用第一个配置
                    self._active_config_name = list(self._configs.keys())[0]
                    logger.info(f"使用第一个配置作为活动配置: {self._active_config_name}")
                    
                logger.info(f"成功加载 {config_count} 个配置")
                    
            except Exception as e:
                logger.error(f"加载 LLM 配置失败: {e}")
        else:
            logger.warning(f"配置文件不存在: {self.config_file}")
    
    def _save_configs(self):
        """保存配置到文件"""
        try:
            data = {
                'active_config': self._active_config_name,
                'configs': {
                    name: config.to_dict()
                    for name, config in self._configs.items()
                }
            }
            
            with open(self.config_file, 'w', encoding='utf-8') as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
            
            logger.info(f"配置已保存到: {self.config_file}")
                
        except Exception as e:
            logger.error(f"保存 LLM 配置失败: {e}")
    
    def get_active_config(self) -> Optional[LLMConfig]:
        """获取当前活动配置"""
        if self._active_config_name and self._active_config_name in self._configs:
            return self._configs[self._active_config_name]
        # 如果没有活动配置，返回第一个配置
        if self._configs:
            return list(self._configs.values())[0]
        return None
    
    def set_active_config(self, name: str) -> bool:
        """
        设置活动配置
        
        Args:
            name: 配置名称
            
        Returns:
            bool: 是否设置成功
        """
        if name in self._configs:
            self._active_config_name = name
            self._save_configs()
            return True
        return False
    
    def add_config(self, config: LLMConfig) -> bool:
        """
        添加新配置
        
        Args:
            config: LLM 配置
            
        Returns:
            bool: 是否添加成功
        """
        self._configs[config.name] = config
        self._save_configs()
        return True
    
    def remove_config(self, name: str) -> bool:
        """
        删除配置
        
        Args:
            name: 配置名称
            
        Returns:
            bool: 是否删除成功
        """
        if name in self._configs:
            del self._configs[name]
            
            # 如果删除的是活动配置，切换到第一个可用配置
            if self._active_config_name == name:
                if self._configs:
                    self._active_config_name = list(self._configs.keys())[0]
                else:
                    self._active_config_name = None
            
            self._save_configs()
            return True
        return False
    
    def get_all_configs(self) -> Dict[str, LLMConfig]:
        """获取所有配置"""
        return self._configs.copy()
    
    def get_config_names(self) -> list:
        """获取所有配置名称"""
        return list(self._configs.keys())
    
    def get_config(self, name: str) -> Optional[LLMConfig]:
        """获取指定配置"""
        return self._configs.get(name)


# 全局配置管理器实例
_config_manager: Optional[LLMConfigManager] = None


def get_llm_config_manager() -> LLMConfigManager:
    """获取全局 LLM 配置管理器实例"""
    global _config_manager
    if _config_manager is None:
        _config_manager = LLMConfigManager()
    return _config_manager


def get_active_llm_config() -> LLMConfig:
    """获取当前活动的 LLM 配置"""
    return get_llm_config_manager().get_active_config()
