"""终端UI模块 - 提供美观的终端界面显示"""
import os
import sys
import shutil
from datetime import datetime
from typing import Dict, List, Optional
from dataclasses import dataclass, field
from collections import deque

from .logger import ColorCodes, logger


@dataclass
class ServerStats:
    """服务器统计信息"""
    total_requests: int = 0
    successful_requests: int = 0
    failed_requests: int = 0
    total_bytes_sent: int = 0
    start_time: datetime = field(default_factory=datetime.now)
    
    @property
    def uptime(self) -> str:
        """获取运行时长"""
        delta = datetime.now() - self.start_time
        hours, remainder = divmod(delta.seconds, 3600)
        minutes, seconds = divmod(remainder, 60)
        return f"{hours:02d}:{minutes:02d}:{seconds:02d}"
    
    @property
    def success_rate(self) -> float:
        """获取成功率"""
        if self.total_requests == 0:
            return 100.0
        return (self.successful_requests / self.total_requests) * 100


class TerminalUI:
    """终端界面管理器"""
    
    def __init__(self, max_recent_requests: int = 10):
        self.stats = ServerStats()
        self.recent_requests: deque = deque(maxlen=max_recent_requests)
        self.terminal_width = self._get_terminal_width()
        
    def _get_terminal_width(self) -> int:
        """获取终端宽度"""
        try:
            return shutil.get_terminal_size().columns
        except:
            return 80
    
    def clear_screen(self):
        """清屏"""
        os.system('cls' if os.name == 'nt' else 'clear')
    
    def _draw_line(self, char: str = "=", color: str = ColorCodes.CYAN):
        """绘制分隔线"""
        width = min(self.terminal_width - 1, 70)
        print(f"{color}{char * width}{ColorCodes.RESET}")
    
    def _center_text(self, text: str, color: str = ColorCodes.RESET) -> str:
        """居中文字"""
        width = min(self.terminal_width - 1, 70)
        padding = (width - len(text)) // 2
        return f"{' ' * padding}{color}{text}{ColorCodes.RESET}"
    
    def show_banner(self, host: str, port: int):
        """显示启动横幅"""
        self.clear_screen()
        print()
        self._draw_line("=", ColorCodes.GREEN)
        print(self._center_text("VRM MODEL SERVER", ColorCodes.BOLD + ColorCodes.GREEN))
        print(self._center_text(f"http://{host}:{port}", ColorCodes.YELLOW))
        self._draw_line("=", ColorCodes.GREEN)
        print()
        
        # 系统信息
        print(f"  {ColorCodes.BOLD}启动时间:{ColorCodes.RESET} {ColorCodes.YELLOW}{self.stats.start_time.strftime('%Y-%m-%d %H:%M:%S')}{ColorCodes.RESET}")
        print(f"  {ColorCodes.BOLD}服务地址:{ColorCodes.RESET} {ColorCodes.CYAN}http://{host}:{port}{ColorCodes.RESET}")
        print(f"  {ColorCodes.BOLD}Python版本:{ColorCodes.RESET} {ColorCodes.CYAN}{sys.version.split()[0]}{ColorCodes.RESET}")
        print()
        
        # API 列表
        self._draw_line("-", ColorCodes.DIM)
        print(f"  {ColorCodes.BOLD}可用 API 接口:{ColorCodes.RESET}")
        apis = [
            ("GET", "/api/health", "健康检查"),
            ("GET", "/api/vrm/list", "VRM模型列表"),
            ("GET", "/vrm/*", "获取VRM文件"),
            ("GET", "/assets/*", "获取资源文件"),
        ]
        for method, path, desc in apis:
            method_color = ColorCodes.GREEN if method == "GET" else ColorCodes.BLUE
            print(f"    {method_color}{method:6}{ColorCodes.RESET} {ColorCodes.CYAN}{path:20}{ColorCodes.RESET} - {desc}")
        print()
        self._draw_line("=", ColorCodes.GREEN)
        print()
    
    def update_stats(self, status_code: int, bytes_sent: int = 0):
        """更新统计信息"""
        self.stats.total_requests += 1
        self.stats.total_bytes_sent += bytes_sent
        
        if 200 <= status_code < 400:
            self.stats.successful_requests += 1
        else:
            self.stats.failed_requests += 1
    
    def add_request_log(self, method: str, path: str, status_code: int, 
                        duration: float, client_ip: str):
        """添加请求日志"""
        request_info = {
            'time': datetime.now().strftime('%H:%M:%S'),
            'method': method,
            'path': path,
            'status_code': status_code,
            'duration': duration,
            'client_ip': client_ip
        }
        self.recent_requests.append(request_info)
    
    def show_status_bar(self):
        """显示状态栏"""
        self.terminal_width = self._get_terminal_width()
        
        # 状态颜色
        uptime_str = self.stats.uptime
        success_rate = self.stats.success_rate
        
        if success_rate >= 95:
            rate_color = ColorCodes.GREEN
        elif success_rate >= 80:
            rate_color = ColorCodes.YELLOW
        else:
            rate_color = ColorCodes.RED
        
        # 构建状态栏
        status_text = (
            f"{ColorCodes.BOLD}运行时间:{ColorCodes.RESET} {ColorCodes.CYAN}{uptime_str}{ColorCodes.RESET} | "
            f"{ColorCodes.BOLD}请求数:{ColorCodes.RESET} {ColorCodes.GREEN}{self.stats.total_requests}{ColorCodes.RESET} | "
            f"{ColorCodes.BOLD}成功率:{ColorCodes.RESET} {rate_color}{success_rate:.1f}%{ColorCodes.RESET} | "
            f"{ColorCodes.BOLD}发送数据:{ColorCodes.RESET} {ColorCodes.YELLOW}{self._format_bytes(self.stats.total_bytes_sent)}{ColorCodes.RESET}"
        )
        
        print(f"\n{status_text}\n")
    
    def _format_bytes(self, bytes_val: int) -> str:
        """格式化字节数"""
        for unit in ['B', 'KB', 'MB', 'GB']:
            if bytes_val < 1024:
                return f"{bytes_val:.1f}{unit}"
            bytes_val /= 1024
        return f"{bytes_val:.1f}TB"
    
    def show_recent_requests(self, count: int = 5):
        """显示最近请求"""
        if not self.recent_requests:
            return
        
        print(f"  {ColorCodes.BOLD}最近请求:{ColorCodes.RESET}")
        print(f"  {ColorCodes.DIM}{'时间':8} {'方法':6} {'状态':6} {'耗时':10} {'路径'}{ColorCodes.RESET}")
        
        for req in list(self.recent_requests)[-count:]:
            status_color = ColorCodes.GREEN if req['status_code'] < 400 else ColorCodes.RED
            method_color = ColorCodes.GREEN if req['method'] == 'GET' else ColorCodes.BLUE
            
            # 截断路径
            path = req['path'][:30] + '...' if len(req['path']) > 30 else req['path']
            
            print(f"  {req['time']:8} {method_color}{req['method']:6}{ColorCodes.RESET} "
                  f"{status_color}{req['status_code']:6}{ColorCodes.RESET} "
                  f"{req['duration']:>8.2f}ms  {path}")
        print()
    
    def show_help(self):
        """显示帮助信息"""
        print(f"\n  {ColorCodes.BOLD}快捷键:{ColorCodes.RESET}")
        print(f"    {ColorCodes.YELLOW}Ctrl+C{ColorCodes.RESET} - 停止服务器")
        print()


class ProgressBar:
    """进度条组件"""
    
    def __init__(self, total: int, width: int = 40, title: str = ""):
        self.total = total
        self.current = 0
        self.width = width
        self.title = title
    
    def update(self, current: int):
        """更新进度"""
        self.current = current
        self._draw()
    
    def _draw(self):
        """绘制进度条"""
        if self.total == 0:
            return
        
        percent = self.current / self.total
        filled = int(self.width * percent)
        bar = f"{ColorCodes.GREEN}{'█' * filled}{ColorCodes.DIM}{'░' * (self.width - filled)}{ColorCodes.RESET}"
        
        title_str = f"{self.title}: " if self.title else ""
        print(f"\r  {title_str}[{bar}] {percent*100:5.1f}% ({self.current}/{self.total})", end='', flush=True)
    
    def finish(self):
        """完成进度条"""
        self.update(self.total)
        print()  # 换行


# 全局 UI 实例
terminal_ui = TerminalUI()


def get_terminal_ui() -> TerminalUI:
    """获取终端UI实例"""
    return terminal_ui
