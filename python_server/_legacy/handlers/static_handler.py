"""静态资源处理模块 - 优化版本"""
import os
import json
from typing import Tuple, Dict, Any

from core.config.base import SCRIPT_DIR, ASSETS_DIR, VRM_DIR
from core.utils.logger import logger


class StaticHandler:
    """静态资源 API 处理器"""

    # 文件扩展名到 MIME 类型的映射
    CONTENT_TYPES = {
        '.vrm': 'model/gltf-binary',
        '.glb': 'model/gltf-binary',
        '.gltf': 'model/gltf+json',
        '.wav': 'audio/wav',
        '.mp3': 'audio/mpeg',
        '.json': 'application/json',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.html': 'text/html',
        '.css': 'text/css',
        '.js': 'application/javascript',
    }

    def __init__(self):
        self.request_count = 0
        self.error_count = 0

    def _get_content_type(self, file_path: str) -> str:
        """根据文件路径获取 Content-Type"""
        ext = os.path.splitext(file_path)[1].lower()
        return self.CONTENT_TYPES.get(ext, 'application/octet-stream')

    def _send_file(self, handler, file_path: str, status_code: int = 200) -> Tuple[int, int]:
        """
        发送文件响应
        
        Returns:
            Tuple[int, int]: (发送的字节数, HTTP状态码)
        """
        try:
            content_type = self._get_content_type(file_path)
            file_size = os.path.getsize(file_path)
            
            handler.send_response(status_code)
            handler.send_header('Content-Type', content_type)
            handler.send_header('Content-Length', file_size)
            handler.send_header('Accept-Ranges', 'bytes')
            handler.send_cors_headers()
            handler.end_headers()
            
            bytes_sent = 0
            with open(file_path, 'rb') as f:
                while True:
                    chunk = f.read(8192)  # 8KB 块读取
                    if not chunk:
                        break
                    handler.wfile.write(chunk)
                    bytes_sent += len(chunk)
            
            return bytes_sent, status_code
            
        except FileNotFoundError:
            return self._send_404(handler)
        except Exception as e:
            logger.error(f"发送文件失败 {file_path}: {str(e)}")
            return self._send_500(handler, str(e))

    def _send_404(self, handler) -> Tuple[int, int]:
        """发送 404 响应"""
        response = json.dumps({
            'error': 'Not Found',
            'message': '请求的资源不存在'
        }).encode('utf-8')
        
        handler.send_response(404)
        handler.send_header('Content-Type', 'application/json')
        handler.send_header('Content-Length', len(response))
        handler.send_cors_headers()
        handler.end_headers()
        handler.wfile.write(response)
        
        return len(response), 404

    def _send_500(self, handler, error_message: str) -> Tuple[int, int]:
        """发送 500 响应"""
        response = json.dumps({
            'error': 'Internal Server Error',
            'message': error_message
        }).encode('utf-8')

        handler.send_response(500)
        handler.send_header('Content-Type', 'application/json')
        handler.send_header('Content-Length', len(response))
        handler.send_cors_headers()
        handler.end_headers()
        handler.wfile.write(response)

        return len(response), 500

    def _send_error(self, handler, message: str, status_code: int = 400) -> int:
        """发送错误响应"""
        response = json.dumps({
            'error': 'Error',
            'message': message
        }).encode('utf-8')

        handler.send_response(status_code)
        handler.send_header('Content-Type', 'application/json')
        handler.send_header('Content-Length', len(response))
        handler.send_cors_headers()
        handler.end_headers()
        handler.wfile.write(response)

        return len(response)

    def _send_json_response(self, handler, result: dict, status_code: int = 200) -> int:
        """发送 JSON 响应"""
        response_body = json.dumps(result, ensure_ascii=False).encode('utf-8')
        handler.send_response(status_code)
        handler.send_header('Content-Type', 'application/json; charset=utf-8')
        handler.send_header('Content-Length', len(response_body))
        handler.send_cors_headers()
        handler.end_headers()
        handler.wfile.write(response_body)
        return len(response_body)

    def handle_health(self, handler) -> Dict[str, Any]:
        """处理 /api/health 请求 - 返回详细健康状态"""
        logger.debug("收到健康检查请求")
        # 检查 VRM 目录可访问性
        vrm_accessible = os.path.exists(VRM_DIR) and os.access(VRM_DIR, os.R_OK)
        
        # 统计 VRM 文件数量
        vrm_count = 0
        if vrm_accessible:
            vrm_count = len([f for f in os.listdir(VRM_DIR) 
                           if f.lower().endswith('.vrm')])
        
        health_data = {
            'status': 'healthy' if vrm_accessible else 'degraded',
            'service': 'VRM Model Server',
            'version': '1.1.0',
            'checks': {
                'vrm_directory': {
                    'status': 'ok' if vrm_accessible else 'error',
                    'path': VRM_DIR,
                    'accessible': vrm_accessible
                },
                'vrm_files': {
                    'count': vrm_count,
                    'status': 'ok' if vrm_count > 0 else 'warning'
                }
            }
        }
        
        response_body = json.dumps(health_data, ensure_ascii=False).encode('utf-8')
        
        handler.send_response(200)
        handler.send_header('Content-Type', 'application/json; charset=utf-8')
        handler.send_header('Content-Length', len(response_body))
        handler.send_cors_headers()
        handler.end_headers()
        handler.wfile.write(response_body)
        
        return health_data

    def handle_vrm_list(self, handler) -> Dict[str, Any]:
        """处理 /api/vrm/list 请求 - 返回详细的 VRM 文件列表"""
        logger.info("收到 VRM 文件列表请求")
        files = []
        errors = []
        
        if os.path.exists(VRM_DIR):
            for filename in os.listdir(VRM_DIR):
                if filename.lower().endswith('.vrm'):
                    file_path = os.path.join(VRM_DIR, filename)
                    try:
                        stat = os.stat(file_path)
                        files.append({
                            'name': filename,
                            'path': '/vrm/' + filename,
                            'size': stat.st_size,
                            'size_formatted': StaticHandler._format_file_size(stat.st_size),
                            'modified': stat.st_mtime
                        })
                    except Exception as e:
                        errors.append({
                            'file': filename,
                            'error': str(e)
                        })
        else:
            errors.append({
                'path': VRM_DIR,
                'error': 'VRM目录不存在'
            })
        
        # 按文件名排序
        files.sort(key=lambda x: x['name'])
        
        result = {
            'files': files,
            'count': len(files),
            'total_size': sum(f['size'] for f in files),
            'total_size_formatted': StaticHandler._format_file_size(sum(f['size'] for f in files)),
            'errors': errors if errors else None
        }
        
        logger.info(f"返回 VRM 文件列表: {len(files)} 个文件")
        
        response_body = json.dumps(result, ensure_ascii=False).encode('utf-8')
        
        handler.send_response(200)
        handler.send_header('Content-Type', 'application/json; charset=utf-8')
        handler.send_header('Content-Length', len(response_body))
        handler.send_cors_headers()
        handler.end_headers()
        handler.wfile.write(response_body)
        
        return result

    def handle_vrm_file(self, handler, vrm_name: str) -> Tuple[int, int]:
        """处理 /vrm/* 请求 - 返回 VRM 文件"""
        # 安全检查：防止目录遍历攻击
        vrm_name = os.path.basename(vrm_name)
        vrm_path = os.path.join(VRM_DIR, vrm_name)
        
        # 验证文件路径在允许的目录内
        real_vrm_path = os.path.realpath(vrm_path)
        real_vrm_dir = os.path.realpath(VRM_DIR)
        
        if not real_vrm_path.startswith(real_vrm_dir):
            logger.warning(f"检测到路径遍历攻击尝试: {vrm_name}")
            return self._send_404(handler)
        
        if not os.path.exists(vrm_path):
            logger.warning(f"VRM文件不存在: {vrm_name}")
            return self._send_404(handler)
        
        if not os.path.isfile(vrm_path):
            return self._send_404(handler)
        
        file_size = StaticHandler._format_file_size(os.path.getsize(vrm_path))
        logger.info(f"发送VRM文件: {vrm_name} ({file_size})")
        return self._send_file(handler, vrm_path)

    def handle_assets_file(self, handler, file_path: str) -> Tuple[int, int]:
        """处理 /assets/* 请求 - 返回资源文件"""
        logger.debug(f"收到资源文件请求: {file_path}")
        # 安全检查
        safe_path = file_path.replace('..', '').strip('/')
        full_path = os.path.join(SCRIPT_DIR, safe_path)

        # 验证文件路径在允许的目录内
        real_full_path = os.path.realpath(full_path)
        real_script_dir = os.path.realpath(SCRIPT_DIR)

        if not real_full_path.startswith(real_script_dir):
            logger.warning(f"检测到路径遍历攻击尝试: {file_path}")
            return self._send_404(handler)

        # 如果文件不存在，尝试在 VRM 子目录中查找
        if not os.path.exists(full_path):
            # 尝试在 assets/VRM/ 下查找
            if safe_path.startswith('assets/'):
                relative_path = safe_path.replace('assets/', '', 1)
                vrm_path = os.path.join(VRM_DIR, relative_path)
            else:
                vrm_path = os.path.join(VRM_DIR, safe_path)

            if os.path.exists(vrm_path) and os.path.isfile(vrm_path):
                full_path = vrm_path
                logger.debug(f"在 VRM 目录找到资源: {file_path}")
            else:
                logger.warning(f"资源文件不存在: {file_path}")
                return self._send_404(handler)

        if not os.path.isfile(full_path):
            return self._send_404(handler)

        logger.debug(f"发送资源文件: {file_path}")
        return self._send_file(handler, full_path)

    def handle_vrm_upload(self, handler) -> int:
        """处理 /api/vrm/upload 请求 - 上传 VRM 文件"""
        logger.info("收到 VRM 文件上传请求")

        try:
            content_type = handler.headers.get('Content-Type')
            if not content_type or not content_type.startswith('multipart/form-data'):
                return self._send_error(handler, "无效的内容类型，需要 multipart/form-data")

            boundary = content_type.split('=')[1]
            content_length = int(handler.headers.get('Content-Length', 0))
            if content_length == 0:
                return self._send_error(handler, "请求体为空")

            body = handler.rfile.read(content_length)

            parts = body.split(b'--' + boundary.encode())
            file_content = None
            filename = None

            for part in parts:
                if b'Content-Disposition' in part and b'filename="' in part:
                    lines = part.split(b'\r\n')
                    for i, line in enumerate(lines):
                        if b'filename="' in line:
                            filename = line.decode('utf-8').split('filename="')[1].split('"')[0]
                            content_start = i + 3
                            if content_start < len(lines):
                                file_content = b'\r\n'.join(lines[content_start:]).strip()
                            break

            if file_content is None or filename is None:
                return self._send_error(handler, "未找到文件内容")

            if not filename.lower().endswith('.vrm'):
                return self._send_error(handler, "只支持 .vrm 文件")

            file_path = os.path.join(VRM_DIR, filename)

            if not file_path.startswith(os.path.realpath(VRM_DIR)):
                return self._send_error(handler, "无效的文件路径", 400)

            with open(file_path, 'wb') as f:
                f.write(file_content)

            logger.info(f"VRM 文件上传成功: {filename}")

            result = {
                'success': True,
                'message': '上传成功',
                'filename': filename,
                'size': len(file_content),
                'path': '/vrm/' + filename
            }
            return self._send_json_response(handler, result)

        except Exception as e:
            logger.error(f"VRM 上传失败: {e}")
            return self._send_error(handler, f"上传失败: {str(e)}", 500)

    @staticmethod
    def _format_file_size(size_bytes: int) -> str:
        """格式化文件大小"""
        for unit in ['B', 'KB', 'MB', 'GB']:
            if size_bytes < 1024:
                return f"{size_bytes:.1f}{unit}"
            size_bytes /= 1024
        return f"{size_bytes:.1f}TB"

    def _get_animation_files(self, directory: str, subpath: str = '') -> list:
        """获取指定目录下的所有 JSON 动画文件"""
        files = []
        if os.path.exists(directory):
            for filename in os.listdir(directory):
                if filename.lower().endswith('.json'):
                    file_path = os.path.join(directory, filename)
                    try:
                        stat = os.stat(file_path)
                        files.append({
                            'name': filename,
                            'path': f'/assets/VRM/{subpath}/{filename}'.replace('//', '/'),
                            'size': stat.st_size,
                            'modified': stat.st_mtime
                        })
                    except Exception as e:
                        logger.error(f"读取动画文件失败 {filename}: {e}")
        return sorted(files, key=lambda x: x['name'])

    def handle_animation_list(self, handler) -> Dict[str, Any]:
        """处理 /api/vrm/animations/list 请求 - 返回所有待机动画列表"""
        logger.info("收到待机动画列表请求")

        action_dir = os.path.join(VRM_DIR, 'Action')
        animations_dir = os.path.join(VRM_DIR, 'animations')

        result = {
            'actions': {
                'name': '骨骼基础设置',
                'description': '模型的基础骨骼方向和姿态设置',
                'files': self._get_animation_files(action_dir, 'Action')
            },
            'animations': {
                'name': '待机动画',
                'description': '角色的待机循环动画',
                'files': self._get_animation_files(animations_dir, 'animations')
            }
        }

        logger.info(f"返回待机动画列表: Action={len(result['actions']['files'])}, Animation={len(result['animations']['files'])}")

        response_body = json.dumps(result, ensure_ascii=False).encode('utf-8')

        handler.send_response(200)
        handler.send_header('Content-Type', 'application/json; charset=utf-8')
        handler.send_header('Content-Length', len(response_body))
        handler.send_cors_headers()
        handler.end_headers()
        handler.wfile.write(response_body)

        return result
