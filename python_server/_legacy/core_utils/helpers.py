"""
EmotiMate 后端工具函数库
提供通用的辅助功能
"""
import os
import tempfile
import contextlib
import re
from typing import Optional, Callable, Any, Tuple, List
import json


def split_sentences(text: str) -> List[str]:
    """
    将文本分割成句子列表
    处理中英文混合的情况
    
    Args:
        text: 输入文本
        
    Returns:
        句子列表
    """
    if not text:
        return []
    
    sentences = []
    # 句子分隔符（中英文）
    delimiters = r'[.!?。！？\n]+'
    # 分割文本
    parts = re.split(delimiters, text.strip())
    # 清理空字符串
    sentences = [part.strip() for part in parts if part.strip()]
    return sentences


def mask_sensitive_data(data: str, visible_start: int = 4, visible_end: int = 0) -> str:
    """
    掩盖敏感数据，用于日志输出
    
    Args:
        data: 原始数据
        visible_start: 开头可见的字符数
        visible_end: 结尾可见的字符数
        
    Returns:
        掩盖后的数据
    """
    if not data or len(data) <= visible_start + visible_end:
        return "***"
    
    if visible_end == 0:
        return data[:visible_start] + "..."
    else:
        return data[:visible_start] + "..." + data[-visible_end:]


def validate_url(url: str) -> bool:
    """
    验证 URL 格式是否有效
    
    Args:
        url: 待验证的 URL
        
    Returns:
        是否有效
    """
    if not url:
        return False
    
    pattern = re.compile(
        r'^https?://'  # http:// 或 https://
        r'(?:(?:[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?\.)+'  # 域名
        r'(?:[A-Z]{2,6}\.?|[A-Z0-9-]{2,}\.?)|'  # 顶级域
        r'localhost|'  # localhost
        r'\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})'  # IP地址
        r'(?::\d+)?'  # 可选端口
        r'(?:/?|[/?]\S+)$', re.IGNORECASE)
    
    return bool(pattern.match(url))


def validate_api_key(api_key: str) -> Tuple[bool, str]:
    """
    验证 API key 格式
    
    Args:
        api_key: 待验证的 API key
        
    Returns:
        (是否有效, 错误信息)
    """
    if not api_key:
        return False, "API key 不能为空"
    
    if len(api_key) < 8:
        return False, "API key 长度太短"
    
    if len(api_key) > 200:
        return False, "API key 长度太长"
    
    return True, ""


def validate_model_name(model: str) -> Tuple[bool, str]:
    """
    验证模型名称
    
    Args:
        model: 待验证的模型名称
        
    Returns:
        (是否有效, 错误信息)
    """
    if not model:
        return False, "模型名称不能为空"
    
    if len(model) > 100:
        return False, "模型名称太长"
    
    return True, ""


@contextlib.contextmanager
def temporary_file(suffix: str = ".tmp", directory: Optional[str] = None):
    """
    安全的临时文件上下文管理器
    确保临时文件最终被删除
    
    Args:
        suffix: 文件后缀
        directory: 指定目录，默认使用系统临时目录
        
    Yields:
        临时文件路径
    """
    temp_path = None
    try:
        fd, temp_path = tempfile.mkstemp(suffix=suffix, dir=directory)
        os.close(fd)  # 关闭文件描述符
        yield temp_path
    finally:
        if temp_path and os.path.exists(temp_path):
            try:
                os.unlink(temp_path)
            except:
                pass


def sanitize_filename(filename: str) -> str:
    """
    清理文件名，防止路径遍历攻击
    
    Args:
        filename: 原始文件名
        
    Returns:
        安全的文件名
    """
    if not filename:
        return "unknown"
    
    # 移除路径分隔符
    filename = os.path.basename(filename)
    # 移除危险字符
    filename = re.sub(r'[^\w\s\-.]', '', filename)
    # 限制长度
    filename = filename[:200]
    return filename


def safe_json_load(json_str: str, fallback: Any = None) -> Any:
    """
    安全的 JSON 解析
    
    Args:
        json_str: JSON 字符串
        fallback: 解析失败时的返回值
        
    Returns:
        解析结果或 fallback
    """
    try:
        return json.loads(json_str)
    except (json.JSONDecodeError, TypeError):
        return fallback


def truncate_text(text: str, max_length: int = 500, suffix: str = "...") -> str:
    """
    截断文本到指定长度
    
    Args:
        text: 原始文本
        max_length: 最大长度
        suffix: 截断时的后缀
        
    Returns:
        截断后的文本
    """
    if not text:
        return ""
    
    if len(text) <= max_length:
        return text
    
    return text[:max_length - len(suffix)] + suffix
