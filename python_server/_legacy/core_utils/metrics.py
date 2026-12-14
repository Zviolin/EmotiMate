"""请求追踪和统计模块 - 提供请求性能监控和统计"""
import time
import uuid
from typing import Dict, Optional, List
from dataclasses import dataclass, field
from datetime import datetime
from collections import defaultdict, deque


@dataclass
class RequestMetrics:
    """单个请求的指标数据"""
    request_id: str
    method: str
    path: str
    client_ip: str
    start_time: float
    end_time: Optional[float] = None
    status_code: Optional[int] = None
    bytes_sent: int = 0
    error_message: Optional[str] = None
    
    @property
    def duration(self) -> float:
        """获取请求耗时（毫秒）"""
        if self.end_time is None:
            return (time.time() - self.start_time) * 1000
        return (self.end_time - self.start_time) * 1000
    
    def to_dict(self) -> dict:
        """转换为字典"""
        return {
            'request_id': self.request_id,
            'method': self.method,
            'path': self.path,
            'client_ip': self.client_ip,
            'status_code': self.status_code,
            'duration_ms': round(self.duration, 2),
            'bytes_sent': self.bytes_sent,
            'timestamp': datetime.fromtimestamp(self.start_time).isoformat(),
            'error': self.error_message
        }


class RequestTracker:
    """请求追踪器"""
    
    def __init__(self, max_history: int = 100):
        self.active_requests: Dict[str, RequestMetrics] = {}
        self.request_history: deque = deque(maxlen=max_history)
        self.path_stats: Dict[str, dict] = defaultdict(lambda: {
            'count': 0,
            'total_duration': 0,
            'errors': 0,
            'avg_duration': 0
        })
        self._lock_time = time.time()
    
    def start_request(self, method: str, path: str, client_ip: str) -> str:
        """开始追踪请求"""
        request_id = str(uuid.uuid4())[:8]
        metrics = RequestMetrics(
            request_id=request_id,
            method=method,
            path=path,
            client_ip=client_ip,
            start_time=time.time()
        )
        self.active_requests[request_id] = metrics
        return request_id
    
    def end_request(self, request_id: str, status_code: int, 
                    bytes_sent: int = 0, error_message: Optional[str] = None):
        """结束请求追踪"""
        if request_id not in self.active_requests:
            return None
        
        metrics = self.active_requests.pop(request_id)
        metrics.end_time = time.time()
        metrics.status_code = status_code
        metrics.bytes_sent = bytes_sent
        metrics.error_message = error_message
        
        # 添加到历史记录
        self.request_history.append(metrics)
        
        # 更新路径统计
        self._update_path_stats(metrics)
        
        return metrics
    
    def _update_path_stats(self, metrics: RequestMetrics):
        """更新路径统计"""
        key = f"{metrics.method} {metrics.path}"
        stats = self.path_stats[key]
        stats['count'] += 1
        stats['total_duration'] += metrics.duration
        stats['avg_duration'] = stats['total_duration'] / stats['count']
        
        if metrics.status_code and metrics.status_code >= 400:
            stats['errors'] += 1
    
    def get_active_requests(self) -> List[RequestMetrics]:
        """获取当前活跃请求"""
        return list(self.active_requests.values())
    
    def get_recent_requests(self, count: int = 10) -> List[RequestMetrics]:
        """获取最近请求"""
        return list(self.request_history)[-count:]
    
    def get_slow_requests(self, threshold_ms: float = 1000) -> List[RequestMetrics]:
        """获取慢请求"""
        return [r for r in self.request_history if r.duration > threshold_ms]
    
    def get_error_requests(self) -> List[RequestMetrics]:
        """获取错误请求"""
        return [r for r in self.request_history 
                if r.status_code and r.status_code >= 400]
    
    def get_path_summary(self) -> Dict[str, dict]:
        """获取路径统计摘要"""
        return dict(self.path_stats)
    
    def get_summary(self) -> dict:
        """获取总体统计摘要"""
        total_requests = len(self.request_history)
        if total_requests == 0:
            return {
                'total_requests': 0,
                'avg_duration': 0,
                'error_rate': 0,
                'active_requests': len(self.active_requests)
            }
        
        total_duration = sum(r.duration for r in self.request_history)
        error_count = sum(1 for r in self.request_history 
                         if r.status_code and r.status_code >= 400)
        
        return {
            'total_requests': total_requests,
            'avg_duration': round(total_duration / total_requests, 2),
            'error_rate': round(error_count / total_requests * 100, 2),
            'active_requests': len(self.active_requests),
            'slow_requests': len(self.get_slow_requests()),
            'error_requests': error_count
        }


class PerformanceMonitor:
    """性能监控器"""
    
    def __init__(self, window_size: int = 60):
        self.window_size = window_size
        self.request_times: deque = deque(maxlen=window_size)
        self.error_count = 0
        self.total_requests = 0
        self._start_time = time.time()
    
    def record_request(self, duration_ms: float, is_error: bool = False):
        """记录请求性能"""
        self.request_times.append(duration_ms)
        self.total_requests += 1
        if is_error:
            self.error_count += 1
    
    def get_stats(self) -> dict:
        """获取性能统计"""
        if not self.request_times:
            return {
                'avg_response_time': 0,
                'min_response_time': 0,
                'max_response_time': 0,
                'requests_per_second': 0,
                'error_rate': 0
            }
        
        times = list(self.request_times)
        elapsed = time.time() - self._start_time
        
        return {
            'avg_response_time': round(sum(times) / len(times), 2),
            'min_response_time': round(min(times), 2),
            'max_response_time': round(max(times), 2),
            'requests_per_second': round(self.total_requests / elapsed, 2) if elapsed > 0 else 0,
            'error_rate': round(self.error_count / self.total_requests * 100, 2) if self.total_requests > 0 else 0
        }
    
    def reset(self):
        """重置统计"""
        self.request_times.clear()
        self.error_count = 0
        self.total_requests = 0
        self._start_time = time.time()


# 全局追踪器实例
request_tracker = RequestTracker()
performance_monitor = PerformanceMonitor()


def get_request_tracker() -> RequestTracker:
    """获取请求追踪器实例"""
    return request_tracker


def get_performance_monitor() -> PerformanceMonitor:
    """获取性能监控器实例"""
    return performance_monitor
