"""
LLM Handler 工具函数
提取重复使用的功能
"""
import os
import base64
import io
from typing import Optional, Dict, Any, List, Tuple
import requests
from threading import Lock

from core.utils.logger import get_logger
from core.utils.helpers import (
    split_sentences,
    mask_sensitive_data,
    validate_url,
    validate_api_key,
    validate_model_name,
    temporary_file,
    sanitize_filename,
    safe_json_load,
    truncate_text
)
from core.config.server import get_server_config


logger = get_logger()
_config = get_server_config()
_sse_data_lock = Lock()


def build_fdm_audio_url(audio_filename: str = "") -> str:
    """构建 FDM API URL"""
    base_url = _config.fdm_base_url
    endpoint = _config.fdm_api_config.get("audio2expression_endpoint", "/api/fdm/audio2expression")
    return f"{base_url}{endpoint}"


def call_fdm_audio2expression(audio_data: bytes, audio_filename: str = "") -> Optional[Dict[str, Any]]:
    """
    调用 FDM Audio2Expression API
    
    Args:
        audio_data: 音频数据
        audio_filename: 音频文件名
        
    Returns:
        FDM 响应数据，失败返回 None
    """
    try:
        # 编码音频数据
        audio_base64 = base64.b64encode(audio_data).decode('utf-8')
        
        api_url = build_fdm_audio_url(audio_filename)
        timeout = _config.fdm_api_config.get("timeout", 60)
        
        logger.info(f"调用 FDM API: {api_url}")
        
        response = requests.post(
            api_url,
            json={
                "audio_data": audio_base64,
                "audio_filename": audio_filename
            },
            timeout=timeout
        )
        
        response.raise_for_status()
        result = response.json()
        
        logger.info("FDM API 调用成功")
        return result
        
    except requests.exceptions.Timeout:
        logger.error("FDM API 调用超时")
    except requests.exceptions.RequestException as e:
        logger.error(f"FDM API 调用失败: {str(e)}")
    except Exception as e:
        logger.error(f"FDM API 调用异常: {str(e)}")
    
    return None


def validate_llm_config(config_data: Dict[str, Any]) -> Tuple[bool, str]:
    """
    验证 LLM 配置
    
    Args:
        config_data: 配置数据
        
    Returns:
        (是否有效, 错误信息)
    """
    if not config_data:
        return False, "配置数据为空"
    
    # 验证必要字段
    required_fields = ["api_key", "base_url", "model"]
    for field in required_fields:
        if field not in config_data or not config_data.get(field):
            return False, f"缺少必要字段: {field}"
    
    # 验证 API Key
    is_valid, error_msg = validate_api_key(config_data.get("api_key", ""))
    if not is_valid:
        return False, error_msg
    
    # 验证 Base URL
    if not validate_url(config_data.get("base_url", "")):
        return False, "Base URL 格式无效"
    
    # 验证 Model 名称
    is_valid, error_msg = validate_model_name(config_data.get("model", ""))
    if not is_valid:
        return False, error_msg
    
    return True, ""


def make_sse_data(data_type: str, **kwargs) -> str:
    """
    创建 SSE 数据字符串
    
    Args:
        data_type: 数据类型
        **kwargs: 数据内容
        
    Returns:
        SSE 格式字符串
    """
    data = {"type": data_type, **kwargs}
    
    with _sse_data_lock:
        try:
            import json
            json_str = json.dumps(data, ensure_ascii=False)
            return f"data: {json_str}\n\n"
        except Exception as e:
            logger.error(f"JSON 序列化失败: {e}")
            return ""


def make_sse_done() -> str:
    """创建 SSE 完成标记"""
    return "data: [DONE]\n\n"


def audio_to_base64(audio_data: bytes) -> str:
    """将音频数据转换为 Base64 字符串"""
    return base64.b64encode(audio_data).decode('utf-8')


def base64_to_audio(base64_str: str) -> bytes:
    """将 Base64 字符串转换为音频数据"""
    try:
        return base64.b64decode(base64_str)
    except Exception as e:
        logger.error(f"Base64 解码失败: {e}")
        return b""


def save_temp_audio(audio_data: bytes) -> Optional[str]:
    """
    保存音频数据到临时文件
    
    Args:
        audio_data: 音频数据
        
    Returns:
        临时文件路径，失败返回 None
    """
    try:
        # 创建临时文件
        temp_dir = "temp_audio"
        os.makedirs(temp_dir, exist_ok=True)
        
        import uuid
        temp_filename = os.path.join(temp_dir, f"audio_{uuid.uuid4().hex}.wav")
        
        with open(temp_filename, "wb") as f:
            f.write(audio_data)
        
        return temp_filename
        
    except Exception as e:
        logger.error(f"保存临时音频失败: {e}")
        return None


def cleanup_temp_file(file_path: str):
    """安全删除临时文件"""
    try:
        if file_path and os.path.exists(file_path):
            os.remove(file_path)
            logger.debug(f"临时文件已删除: {file_path}")
    except Exception as e:
        logger.error(f"删除临时文件失败: {e}")


def log_sensitive_data(key: str, value: Any):
    """
    安全记录敏感数据到日志，会自动脱敏
    
    Args:
        key: 数据键
        value: 数据值
    """
    if not _config.security_config.get("mask_sensitive_logs", True):
        logger.debug(f"{key}: {value}")
        return
    
    if isinstance(value, str):
        if "key" in key.lower() or "token" in key.lower() or "secret" in key.lower():
            logger.debug(f"{key}: {mask_sensitive_data(value)}")
        else:
            logger.debug(f"{key}: {truncate_text(value, 200)}")
    else:
        logger.debug(f"{key}: {value}")
