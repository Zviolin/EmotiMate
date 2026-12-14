"""会话管理处理器"""
from http.server import BaseHTTPRequestHandler
from typing import Dict, Any

from core.utils.session_manager import session_manager
from core.utils.logger import logger

class SessionHandler:
    """会话管理 API 处理器"""
    
    def __init__(self):
        pass
    
    def _send_json_response(self, handler: BaseHTTPRequestHandler, 
                           data: Dict[str, Any], status_code: int = 200):
        """发送 JSON 响应"""
        import json
        response_body = json.dumps(data, ensure_ascii=False).encode('utf-8')
        handler.send_response(status_code)
        handler.send_header('Content-Type', 'application/json; charset=utf-8')
        handler.send_header('Content-Length', len(response_body))
        handler.send_cors_headers()
        handler.end_headers()
        handler.wfile.write(response_body)
        return len(response_body)
    
    def _send_error(self, handler: BaseHTTPRequestHandler, 
                   message: str, status_code: int = 400):
        """发送错误响应"""
        error_data = {
            "error": message,
            "status_code": status_code
        }
        return self._send_json_response(handler, error_data, status_code)
    
    def _parse_json_body(self, handler: BaseHTTPRequestHandler) -> Dict[str, Any]:
        """解析 JSON 请求体"""
        import json
        try:
            content_length = int(handler.headers.get('Content-Length', 0))
            if content_length == 0:
                return {}
            body = handler.rfile.read(content_length).decode('utf-8')
            return json.loads(body)
        except Exception as e:
            logger.error(f"解析 JSON 失败: {e}")
            return None
    
    def handle_create_session(self, handler: BaseHTTPRequestHandler) -> int:
        """创建新会话"""
        data = self._parse_json_body(handler) or {}
        config_name = data.get('config_name', '')
        session_name = data.get('name', '')

        session_id = session_manager.create_session(config_name)

        if session_name:
            session_manager.update_session_name(session_id, session_name)

        result = {
            "success": True,
            "session_id": session_id,
            "message": "会话创建成功"
        }
        return self._send_json_response(handler, result)
    
    def handle_list_sessions(self, handler: BaseHTTPRequestHandler) -> int:
        """列出所有会话"""
        sessions = session_manager.list_sessions()
        
        result = {
            "success": True,
            "sessions": sessions
        }
        return self._send_json_response(handler, result)
    
    def handle_get_session(self, handler: BaseHTTPRequestHandler) -> int:
        """获取会话详情"""
        data = self._parse_json_body(handler)
        if not data:
            return self._send_error(handler, "无效的 JSON 请求体")
        
        session_id = data.get('session_id')
        if not session_id:
            return self._send_error(handler, "缺少会话 ID")
        
        session_data = session_manager.load_session(session_id)
        if not session_data:
            return self._send_error(handler, "会话不存在")
        
        result = {
            "success": True,
            "session": session_data
        }
        return self._send_json_response(handler, result)
    
    def handle_delete_session(self, handler: BaseHTTPRequestHandler) -> int:
        """删除会话"""
        data = self._parse_json_body(handler)
        if not data:
            return self._send_error(handler, "无效的 JSON 请求体")

        session_id = data.get('session_id')
        if not session_id:
            return self._send_error(handler, "缺少会话 ID")

        success, message = session_manager.delete_session(session_id)
        
        if not success:
            return self._send_error(handler, message)

        result = {
            "success": True,
            "message": message
        }
        return self._send_json_response(handler, result)

    def handle_update_session_name(self, handler: BaseHTTPRequestHandler) -> int:
        """更新会话名称"""
        data = self._parse_json_body(handler)
        if not data:
            return self._send_error(handler, "无效的 JSON 请求体")

        session_id = data.get('session_id')
        if not session_id:
            return self._send_error(handler, "缺少会话 ID")

        name = data.get('name')
        if not name:
            return self._send_error(handler, "缺少会话名称")

        success = session_manager.update_session_name(session_id, name)
        if not success:
            return self._send_error(handler, "会话更新失败")

        result = {
            "success": True,
            "message": "会话名称更新成功"
        }
        return self._send_json_response(handler, result)

    def handle_get_session_with_data(self, handler: BaseHTTPRequestHandler, data: Dict[str, Any]) -> int:
        """获取会话详情（直接传入数据）"""
        session_id = data.get('session_id')
        if not session_id:
            return self._send_error(handler, "缺少会话 ID")

        session_data = session_manager.load_session(session_id)
        if not session_data:
            return self._send_error(handler, "会话不存在")

        result = {
            "success": True,
            "session": session_data
        }
        return self._send_json_response(handler, result)

    def handle_delete_session_with_data(self, handler: BaseHTTPRequestHandler, data: Dict[str, Any]) -> int:
        """删除会话（直接传入数据）"""
        session_id = data.get('session_id')
        if not session_id:
            return self._send_error(handler, "缺少会话 ID")

        success, message = session_manager.delete_session(session_id)
        
        if not success:
            return self._send_error(handler, message)

        result = {
            "success": True,
            "message": message
        }
        return self._send_json_response(handler, result)

    def handle_update_session_name_with_data(self, handler: BaseHTTPRequestHandler, data: Dict[str, Any]) -> int:
        """更新会话名称（直接传入数据）"""
        session_id = data.get('session_id')
        if not session_id:
            return self._send_error(handler, "缺少会话 ID")

        name = data.get('name')
        if not name:
            return self._send_error(handler, "缺少会话名称")

        success = session_manager.update_session_name(session_id, name)
        if not success:
            return self._send_error(handler, "会话更新失败")

        result = {
            "success": True,
            "message": "会话名称更新成功"
        }
        return self._send_json_response(handler, result)

    def handle_rollback_session(self, handler: BaseHTTPRequestHandler) -> int:
        """回滚会话到上一次对话"""
        data = self._parse_json_body(handler)
        if not data:
            return self._send_error(handler, "无效的 JSON 请求体")

        session_id = data.get('session_id')
        if not session_id:
            return self._send_error(handler, "缺少会话 ID")

        success, message = session_manager.rollback_session(session_id)
        
        if not success:
            return self._send_error(handler, message)

        result = {
            "success": True,
            "message": message
        }
        return self._send_json_response(handler, result)

    def handle_delete_qa(self, handler: BaseHTTPRequestHandler) -> int:
        """删除单个问答"""
        data = self._parse_json_body(handler)
        if not data:
            return self._send_error(handler, "无效的 JSON 请求体")

        session_id = data.get('session_id')
        qa_id = data.get('qa_id')
        if not session_id or not qa_id:
            return self._send_error(handler, "缺少 session_id 或 qa_id")

        success, message = session_manager.delete_qa(session_id, qa_id)
        
        if not success:
            return self._send_error(handler, message)

        result = {
            "success": True,
            "message": message
        }
        return self._send_json_response(handler, result)

# 全局会话处理器实例
session_handler = SessionHandler()
