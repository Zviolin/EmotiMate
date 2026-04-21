"""日志系统模块 - 提供彩色格式化的日志输出"""
import logging
import sys
from datetime import datetime
from typing import Optional


class ColorCodes:
    """ANSI 颜色代码"""
    RESET = '\033[0m'
    BOLD = '\033[1m'
    DIM = '\033[2m'
    
    # 前景色
    BLACK = '\033[30m'
    RED = '\033[31m'
    GREEN = '\033[32m'
    YELLOW = '\033[33m'
    BLUE = '\033[34m'
    MAGENTA = '\033[35m'
    CYAN = '\033[36m'
    WHITE = '\033[37m'
    
    # 背景色
    BG_BLACK = '\033[40m'
    BG_RED = '\033[41m'
    BG_GREEN = '\033[42m'
    BG_YELLOW = '\033[43m'
    BG_BLUE = '\033[44m'
    BG_MAGENTA = '\033[45m'
    BG_CYAN = '\033[46m'
    BG_WHITE = '\033[47m'


class ColoredFormatter(logging.Formatter):
    """彩色日志格式化器"""
    
    # 日志级别对应的颜色
    LEVEL_COLORS = {
        logging.DEBUG: ColorCodes.CYAN,
        logging.INFO: ColorCodes.GREEN,
        logging.WARNING: ColorCodes.YELLOW,
        logging.ERROR: ColorCodes.RED,
        logging.CRITICAL: ColorCodes.BG_RED + ColorCodes.WHITE,
    }
    
    def __init__(self, fmt: Optional[str] = None, datefmt: Optional[str] = None):
        super().__init__(fmt, datefmt)
    
    def format(self, record: logging.LogRecord) -> str:
        # 保存原始值
        original_levelname = record.levelname
        original_msg = record.msg
        
        # 添加颜色
        color = self.LEVEL_COLORS.get(record.levelno, ColorCodes.RESET)
        record.levelname = f"{color}{ColorCodes.BOLD}{record.levelname}{ColorCodes.RESET}"
        
        # 格式化消息
        formatted = super().format(record)
        
        # 恢复原始值
        record.levelname = original_levelname
        record.msg = original_msg
        
        return formatted


class RequestLogFormatter(logging.Formatter):
    """请求日志专用格式化器"""
    
    # HTTP 状态码颜色
    STATUS_COLORS = {
        '2': ColorCodes.GREEN,   # 2xx 成功
        '3': ColorCodes.CYAN,    # 3xx 重定向
        '4': ColorCodes.YELLOW,  # 4xx 客户端错误
        '5': ColorCodes.RED,     # 5xx 服务器错误
    }
    
    # HTTP 方法颜色
    METHOD_COLORS = {
        'GET': ColorCodes.GREEN,
        'POST': ColorCodes.BLUE,
        'PUT': ColorCodes.YELLOW,
        'DELETE': ColorCodes.RED,
        'PATCH': ColorCodes.MAGENTA,
        'OPTIONS': ColorCodes.CYAN,
    }
    
    def format(self, record: logging.LogRecord) -> str:
        # 如果有额外信息，格式化它们
        if hasattr(record, 'method'):
            method_color = self.METHOD_COLORS.get(record.method, ColorCodes.WHITE)
            record.method = f"{method_color}{ColorCodes.BOLD}{record.method}{ColorCodes.RESET}"
        
        if hasattr(record, 'status_code'):
            status_str = str(record.status_code)
            status_color = self.STATUS_COLORS.get(status_str[0], ColorCodes.WHITE)
            record.status_code = f"{status_color}{ColorCodes.BOLD}{record.status_code}{ColorCodes.RESET}"
        
        if hasattr(record, 'duration'):
            duration = record.duration
            if duration < 100:
                duration_color = ColorCodes.GREEN
            elif duration < 500:
                duration_color = ColorCodes.YELLOW
            else:
                duration_color = ColorCodes.RED
            record.duration = f"{duration_color}{duration:.2f}ms{ColorCodes.RESET}"
        
        return super().format(record)


class Logger:
    """日志管理器"""
    
    _instance: Optional['Logger'] = None
    _initialized = False
    
    def __new__(cls, *args, **kwargs):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
        return cls._instance
    
    def __init__(self, name: str = "VRM_Server", level: int = logging.INFO):
        if Logger._initialized:
            return
        
        self.logger = logging.getLogger(name)
        self.logger.setLevel(level)
        self.logger.handlers = []  # 清除现有处理器
        
        # 控制台处理器
        console_handler = logging.StreamHandler(sys.stdout)
        console_handler.setLevel(level)
        
        # 设置格式化器
        formatter = ColoredFormatter(
            fmt='%(asctime)s | %(levelname)s | %(message)s',
            datefmt='%H:%M:%S'
        )
        console_handler.setFormatter(formatter)
        
        self.logger.addHandler(console_handler)
        
        # 请求日志专用处理器
        self.request_logger = logging.getLogger(f"{name}.requests")
        self.request_logger.setLevel(level)
        self.request_logger.handlers = []
        
        request_handler = logging.StreamHandler(sys.stdout)
        request_handler.setLevel(level)
        request_formatter = RequestLogFormatter(
            fmt='%(asctime)s | %(message)s',
            datefmt='%H:%M:%S'
        )
        request_handler.setFormatter(request_formatter)
        self.request_logger.addHandler(request_handler)
        
        Logger._initialized = True
    
    def debug(self, msg: str, *args, **kwargs):
        """调试日志"""
        self.logger.debug(msg, *args, **kwargs)
    
    def info(self, msg: str, *args, **kwargs):
        """信息日志"""
        self.logger.info(msg, *args, **kwargs)
    
    def warning(self, msg: str, *args, **kwargs):
        """警告日志"""
        self.logger.warning(msg, *args, **kwargs)
    
    def error(self, msg: str, *args, **kwargs):
        """错误日志"""
        self.logger.error(msg, *args, **kwargs)
    
    def critical(self, msg: str, *args, **kwargs):
        """严重错误日志"""
        self.logger.critical(msg, *args, **kwargs)
    
    def log_request(self, method: str, path: str, status_code: int, 
                    duration: float, client_ip: str, request_id: str = ""):
        """记录请求日志"""
        extra = {
            'method': method,
            'status_code': status_code,
            'duration': duration,
        }
        
        id_str = f"[{request_id}] " if request_id else ""
        msg = f"{id_str}{method} {path} | Status: {status_code} | Time: {duration:.2f}ms | Client: {client_ip}"
        
        if status_code >= 500:
            self.request_logger.error(msg, extra=extra)
        elif status_code >= 400:
            self.request_logger.warning(msg, extra=extra)
        else:
            self.request_logger.info(msg, extra=extra)
    
    def log_server_start(self, host: str, port: int, apis: list):
        """记录服务器启动信息"""
        self.info(f"{ColorCodes.CYAN}{'='*50}{ColorCodes.RESET}")
        self.info(f"{ColorCodes.BOLD}{ColorCodes.GREEN}  VRM Model Server 启动成功{ColorCodes.RESET}")
        self.info(f"{ColorCodes.CYAN}{'='*50}{ColorCodes.RESET}")
        self.info(f"  服务地址: {ColorCodes.YELLOW}http://{host}:{port}{ColorCodes.RESET}")
        self.info(f"  启动时间: {ColorCodes.YELLOW}{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}{ColorCodes.RESET}")
        self.info(f"{ColorCodes.CYAN}{'-'*50}{ColorCodes.RESET}")
        self.info(f"  {ColorCodes.BOLD}API 接口列表:{ColorCodes.RESET}")
        for api in apis:
            self.info(f"    {ColorCodes.GREEN}[+]{ColorCodes.RESET} {api}")
        self.info(f"{ColorCodes.CYAN}{'='*50}{ColorCodes.RESET}")


# 全局日志实例
logger = Logger()


def get_logger() -> Logger:
    """获取日志实例"""
    return logger
