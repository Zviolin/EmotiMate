"""
服务器配置管理
"""
import json
import os
from typing import Dict, Any
from core.config.base import BaseConfig


class ServerConfig(BaseConfig):
    """服务器配置"""
    
    def __init__(self, config_dir: str = "config"):
        super().__init__(config_dir, "server_config")
        
    def _default_config(self) -> Dict[str, Any]:
        return {
            "host": "0.0.0.0",
            "port": 8081,
            "debug": False,
            "fdm_api": {
                "base_url": "http://127.0.0.1:8081",
                "audio2expression_endpoint": "/api/fdm/audio2expression",
                "timeout": 60
            },
            "security": {
                "enable_input_validation": True,
                "mask_sensitive_logs": True,
                "max_text_length": 10000
            },
            "temporary_files": {
                "cleanup_interval": 3600,
                "max_age_seconds": 7200
            }
        }
    
    @property
    def host(self) -> str:
        return self.get("host")
    
    @property
    def port(self) -> int:
        return self.get("port")
    
    @property
    def debug(self) -> bool:
        return self.get("debug")
    
    @property
    def fdm_api_config(self) -> dict:
        return self.get("fdm_api")
    
    @property
    def fdm_base_url(self) -> str:
        return self.fdm_api_config.get("base_url", "http://127.0.0.1:8081")
    
    @property
    def security_config(self) -> dict:
        return self.get("security")
    
    @property
    def temp_files_config(self) -> dict:
        return self.get("temporary_files")


# 全局配置实例
_server_config = None

def get_server_config(config_dir: str = "config") -> ServerConfig:
    """获取服务器配置单例"""
    global _server_config
    if _server_config is None:
        _server_config = ServerConfig(config_dir)
    return _server_config
