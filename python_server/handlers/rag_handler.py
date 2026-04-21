"""RAG 处理器 - 处理 RAG 相关 API 请求"""
import json
import os
from typing import Dict, Any, Optional
from http.server import BaseHTTPRequestHandler

from core.utils.logger import logger

# 导入 MiniRAGSystem
class MiniRAGSystem:
    """基于MiniRAG原理的轻量级检索模块实现"""
    def __init__(self):
        self.knowledge_chunks = []
        self.index = {}
        self.load_knowledge_base()
        self.build_index()
    
    def load_knowledge_base(self):
        """加载知识库并分块"""
        try:
            knowledge_base_path = os.path.join(os.path.dirname(__file__), "..", "rag", "psychology_knowledge.md")
            if not os.path.exists(knowledge_base_path):
                logger.warning(f"MiniRAG：警告 - 知识库文件不存在: {knowledge_base_path}")
                return
            
            with open(knowledge_base_path, "r", encoding="utf-8") as f:
                content = f.read()
            
            chunks = self._split_text(content)
            self.knowledge_chunks = chunks
            self.build_index()
            logger.info(f"MiniRAG：知识库加载完成，共分{len(chunks)}个块")
        except Exception as e:
            logger.error(f"MiniRAG：加载知识库失败: {e}")
    
    def load_knowledge_from_content(self, content):
        """从字符串内容加载知识库"""
        try:
            chunks = self._split_text(content)
            self.knowledge_chunks = chunks
            self.build_index()
            logger.info(f"MiniRAG：从内容加载知识库完成，共分{len(chunks)}个块")
            return True
        except Exception as e:
            logger.error(f"MiniRAG：从内容加载知识库失败: {e}")
            return False
    
    def _split_text(self, text, max_chunk_size=600):
        """将文本分割成更小的块（MiniRAG特点）"""
        chunks = []
        
        sections = text.split("###")
        current_chunk = ""
        
        for section in sections:
            if not section.strip():
                continue
            
            section_text = "###" + section
            
            if len(current_chunk) + len(section_text) > max_chunk_size and current_chunk:
                chunks.append({
                    "id": len(chunks),
                    "content": current_chunk.strip()
                })
                current_chunk = section_text
            else:
                current_chunk += section_text
        
        if current_chunk.strip():
            chunks.append({
                "id": len(chunks),
                "content": current_chunk.strip()
            })
        
        return chunks
    
    def build_index(self):
        """构建关键词索引（MiniRAG的核心优化）"""
        keywords = ["焦虑", "抑郁", "压力", "孤独", "考试", "学习", "工作", "失眠", "生病", 
                   "孩子", "老人", "青少年", "职场", "家庭", "朋友", "同学", "同事",
                   "紧张", "担心", "害怕", "难过", "伤心", "失落", "生气", "愤怒", "烦躁",
                   "没考好", "不想学", "不想活", "没意思", "没人陪", "一个人"]
        
        for chunk in self.knowledge_chunks:
            chunk_id = chunk["id"]
            content_lower = chunk["content"].lower()
            
            for keyword in keywords:
                if keyword.lower() in content_lower:
                    if keyword not in self.index:
                        self.index[keyword] = []
                    if chunk_id not in self.index[keyword]:
                        self.index[keyword].append(chunk_id)
        
        logger.info(f"MiniRAG：索引构建完成，共{len(self.index)}个关键词")
    
    def retrieve_context(self, query, top_k=2):
        """根据查询快速检索相关上下文"""
        try:
            matching_chunk_ids = set()
            
            keywords = ["焦虑", "抑郁", "压力", "孤独", "考试", "学习", "工作", "失眠", "生病", 
                       "孩子", "老人", "青少年", "职场", "家庭", "朋友", "同学", "同事",
                       "紧张", "担心", "害怕", "难过", "伤心", "失落", "生气", "愤怒", "烦躁",
                       "没考好", "不想学", "不想活", "没意思", "没人陪", "一个人"]
            
            for keyword in keywords:
                if keyword in query and keyword in self.index:
                    matching_chunk_ids.update(self.index[keyword])
            
            if not matching_chunk_ids:
                import re
                scores = []
                query_lower = query.lower()
                
                for i, chunk in enumerate(self.knowledge_chunks):
                    chunk_lower = chunk["content"].lower()
                    score = 0
                    
                    words = re.findall(r'[\u4e00-\u9fa5]{2,4}', query)
                    for word in words:
                        if word.lower() in chunk_lower:
                            score += 1
                    
                    if score > 0:
                        scores.append((i, score))
                
                scores.sort(key=lambda x: x[1], reverse=True)
                top_chunk_ids = [chunk_id for chunk_id, _ in scores[:top_k]]
            else:
                top_chunk_ids = list(matching_chunk_ids)[:top_k]
            
            top_chunks = [self.knowledge_chunks[chunk_id] for chunk_id in top_chunk_ids if chunk_id < len(self.knowledge_chunks)]
            
            context_parts = []
            for chunk in top_chunks:
                content = chunk["content"]
                if len(content) > 150:
                    content = content[:150] + '...'
                context_parts.append(content)
            
            return '\n\n'.join(context_parts)
        except Exception as e:
            logger.error(f"MiniRAG：检索失败: {e}")
            return ""


class RAGHandler:
    """RAG API 处理器"""

    _knowledge_loaded = False

    def __init__(self):
        self.rag_system = None

    def reset_knowledge_loaded(self):
        """重置知识库加载状态"""
        RAGHandler._knowledge_loaded = False
        self.rag_system = None
        logger.info("知识库加载状态已重置")

    def _ensure_knowledge_loaded(self):
        """延迟加载知识库 - 只在第一次使用时加载"""
        if RAGHandler._knowledge_loaded and self.rag_system:
            return True

        try:
            logger.info("延迟加载 RAG 知识库...")
            self.rag_system = MiniRAGSystem()
            RAGHandler._knowledge_loaded = True
            logger.info("RAG 知识库加载成功")
            return True
        except Exception as e:
            logger.error(f"RAG 知识库加载失败: {e}")
            return False
    
    def _send_json_response(self, handler: BaseHTTPRequestHandler, 
                           data: Dict[str, Any], status_code: int = 200):
        """发送 JSON 响应"""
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
            'error': message,
            'status_code': status_code
        }
        return self._send_json_response(handler, error_data, status_code)
    
    def _parse_json_body(self, handler: BaseHTTPRequestHandler) -> Optional[Dict[str, Any]]:
        """解析 JSON 请求体"""
        try:
            content_length = int(handler.headers.get('Content-Length', 0))
            if content_length == 0:
                return None
            
            body = handler.rfile.read(content_length).decode('utf-8')
            return json.loads(body)
        except (json.JSONDecodeError, ValueError) as e:
            logger.error(f"解析 JSON 请求体失败: {e}")
            return None
    
    def handle_retrieve(self, handler: BaseHTTPRequestHandler) -> int:
        """处理检索请求"""
        logger.info("收到 RAG 检索请求")

        if not self._ensure_knowledge_loaded():
            return self._send_error(handler, "RAG 知识库加载失败")

        data = self._parse_json_body(handler)
        if data is None:
            return self._send_error(handler, "无效的 JSON 请求体")
        
        query = data.get('query')
        if not query:
            return self._send_error(handler, "缺少查询内容")
        
        try:
            context = self.rag_system.retrieve_context(query)
            result = {
                'success': True,
                'query': query,
                'context': context,
                'has_context': bool(context)
            }
            logger.info(f"RAG 检索完成，查询: {query[:50]}...")
            return self._send_json_response(handler, result)
        except Exception as e:
            logger.error(f"RAG 检索失败: {e}")
            return self._send_error(handler, f"检索失败: {str(e)}", 500)
    
    def handle_chat_with_rag(self, handler: BaseHTTPRequestHandler) -> int:
        """处理带 RAG 增强的对话请求"""
        logger.info("收到 RAG 增强对话请求")

        if not self._ensure_knowledge_loaded():
            return self._send_error(handler, "RAG 知识库加载失败")

        # 直接读取请求体
        try:
            content_length = int(handler.headers.get('Content-Length', 0))
            logger.info(f"Content-Length: {content_length}")
            if content_length == 0:
                logger.error("Content-Length 为 0")
                return self._send_error(handler, "无效的 JSON 请求体")
            
            # 读取请求体
            body = handler.rfile.read(content_length).decode('utf-8')
            logger.info(f"请求体: {body[:100]}...")
            data = json.loads(body)
            logger.info(f"解析后的数据: {data}")
        except (json.JSONDecodeError, ValueError) as e:
            logger.error(f"解析 JSON 请求体失败: {e}")
            return self._send_error(handler, "无效的 JSON 请求体")
        
        message = data.get('message')
        if not message:
            return self._send_error(handler, "缺少消息内容")
        
        # 获取会话 ID
        session_id = data.get('session_id')
        
        # 获取可选参数
        system = data.get('system')
        temperature = data.get('temperature')
        max_tokens = data.get('max_tokens')
        config_name = data.get('config_name')
        
        try:
            # 导入会话管理器
            from core.utils.session_manager import session_manager
            
            # 会话管理
            if not session_id:
                # 创建新会话
                session_id = session_manager.create_session(config_name)
                session_data = session_manager.load_session(session_id)
            else:
                # 加载现有会话
                session_data = session_manager.load_session(session_id)
                if not session_data:
                    # 会话不存在，创建新会话
                    session_id = session_manager.create_session(config_name)
                    session_data = session_manager.load_session(session_id)

            # 加载会话历史
            if not session_data:
                logger.error(f"无法加载会话数据: {session_id}")
                return self._send_error(handler, f"会话加载失败: {session_id}")

            messages = session_data.get('messages', [])
            
            # 先检索相关上下文
            context = self.rag_system.retrieve_context(message) if self.rag_system else None
            
            # 构建增强的提示
            if context:
                enhanced_message = f"基于以下上下文回答问题：\n{context}\n\n用户问题：{message}"
            else:
                enhanced_message = message
            
            # 直接调用LLM客户端，使用与LLMHandler相同的导入路径
            from core.config.llm import get_llm_config_manager
            from core.clients.llm import LLMClient, LLMMessage
            
            # 获取配置
            config_manager = get_llm_config_manager()
            if config_name:
                config = config_manager.get_config(config_name)
                if not config:
                    return self._send_error(handler, f'配置不存在: {config_name}')
            else:
                config = config_manager.get_active_config()
            
            # 添加新消息到会话历史
            messages.append({"role": "user", "content": message})
            
            # 转换为 LLM 消息格式
            llm_messages = []
            for msg in messages:
                llm_messages.append(LLMMessage(role=msg['role'], content=msg['content']))
            
            # 创建客户端并生成响应
            client = LLMClient(config)
            response = client.chat_with_history(llm_messages, system=system, temperature=temperature, max_tokens=max_tokens)
            
            # 添加助手回复到历史
            messages.append({"role": "assistant", "content": response})

            # 保存会话
            session_manager.save_session(session_id, messages, config_name)

            # 生成会话名称（根据首条消息内容）
            if len(messages) >= 2 and not session_data.get('name'):
                session_name = self._generate_session_name(messages)
                if session_name:
                    session_manager.update_session_name(session_id, session_name)

            # 发送响应
            result = {
                'success': True,
                'response': response,
                'model': config.model,
                'config_name': config.name,
                'session_id': session_id
            }
            return self._send_json_response(handler, result)

        except Exception as e:
            logger.error(f"RAG 增强对话失败: {e}")
            import traceback
            traceback.print_exc()
            return self._send_error(handler, f"对话失败: {str(e)}", 500)

    def _generate_session_name(self, messages: list) -> str:
        """根据用户首条消息生成会话名称（取前8个字，截断加省略号）"""
        try:
            user_message = ""
            for msg in messages:
                if msg.get('role') == 'user':
                    user_message = msg.get('content', '')
                    break

            if not user_message:
                return ""

            # 去除空白字符后取前8个字
            user_message = user_message.strip()
            if len(user_message) <= 8:
                session_name = user_message
            else:
                session_name = user_message[:8] + "..."

            logger.info(f"RAG 生成会话名称: {session_name}")
            return session_name

        except Exception as e:
            logger.error(f"生成会话名称失败: {e}")
            return ""

    def handle_get_knowledge_status(self, handler: BaseHTTPRequestHandler) -> int:
        """获取知识库状态"""
        try:
            if not self._ensure_knowledge_loaded() or not self.rag_system:
                # 尝试重置并重新加载
                self.reset_knowledge_loaded()
                self._ensure_knowledge_loaded()
                
                status = {
                    'success': True,
                    'knowledge_chunks_count': 0,
                    'index_keywords_count': 0,
                    'is_loaded': False
                }
            else:
                status = {
                    'success': True,
                    'knowledge_chunks_count': len(self.rag_system.knowledge_chunks),
                    'index_keywords_count': len(self.rag_system.index),
                    'is_loaded': len(self.rag_system.knowledge_chunks) > 0
                }
            return self._send_json_response(handler, status)
        except Exception as e:
            logger.error(f"获取知识库状态失败: {e}")
            return self._send_error(handler, f"获取状态失败: {str(e)}", 500)
    
    def handle_upload_knowledge(self, handler: BaseHTTPRequestHandler) -> int:
        """处理知识库上传请求"""
        logger.info("收到知识库上传请求")

        if not self._ensure_knowledge_loaded():
            return self._send_error(handler, "RAG 知识库初始化失败")

        try:
            content_type = handler.headers.get('Content-Type')
            if not content_type or not content_type.startswith('multipart/form-data'):
                return self._send_error(handler, "无效的内容类型，需要 multipart/form-data")
            
            # 解析boundary
            boundary = content_type.split('=')[1]
            
            # 读取请求体
            content_length = int(handler.headers.get('Content-Length', 0))
            if content_length == 0:
                return self._send_error(handler, "请求体为空")
            
            body = handler.rfile.read(content_length)
            
            # 解析multipart/form-data
            parts = body.split(b'--' + boundary.encode())
            file_content = None
            
            for part in parts:
                if b'Content-Disposition' in part:
                    # 找到文件部分
                    lines = part.split(b'\r\n')
                    for i, line in enumerate(lines):
                        if b'filename="' in line:
                            # 提取文件内容
                            content_start = i + 3  # 跳过Content-Disposition和Content-Type行
                            if content_start < len(lines):
                                file_content = b'\r\n'.join(lines[content_start:]).strip()
                                break
            
            if file_content is None:
                return self._send_error(handler, "未找到文件内容")
            
            # 解码文件内容
            try:
                content = file_content.decode('utf-8')
            except UnicodeDecodeError:
                return self._send_error(handler, "文件编码错误，需要UTF-8编码")
            
            # 加载知识库
            success = self.rag_system.load_knowledge_from_content(content)
            if success:
                result = {
                    'success': True,
                    'message': '知识库上传成功',
                    'knowledge_chunks_count': len(self.rag_system.knowledge_chunks),
                    'index_keywords_count': len(self.rag_system.index)
                }
                return self._send_json_response(handler, result)
            else:
                return self._send_error(handler, "知识库上传失败", 500)
                
        except Exception as e:
            logger.error(f"知识库上传失败: {e}")
            return self._send_error(handler, f"上传失败: {str(e)}", 500)
    
    def handle_get_knowledge_files(self, handler: BaseHTTPRequestHandler) -> int:
        """获取知识库文件列表"""
        try:
            # 获取知识库目录
            knowledge_dir = os.path.join(os.path.dirname(__file__), "..", "rag")
            files = []
            
            if os.path.exists(knowledge_dir):
                for filename in os.listdir(knowledge_dir):
                    if filename.endswith('.md'):
                        file_path = os.path.join(knowledge_dir, filename)
                        file_stats = os.stat(file_path)
                        files.append({
                            'name': filename,
                            'path': file_path.replace(os.path.dirname(__file__), ''),
                            'size': file_stats.st_size,
                            'modified': file_stats.st_mtime
                        })
            
            result = {
                'success': True,
                'files': files,
                'count': len(files)
            }
            return self._send_json_response(handler, result)
        except Exception as e:
            logger.error(f"获取知识库文件列表失败: {e}")
            return self._send_error(handler, f"获取文件列表失败: {str(e)}", 500)

    def handle_delete_knowledge_file(self, handler: BaseHTTPRequestHandler) -> int:
        """删除知识库文件"""
        try:
            content_length = int(handler.headers.get('Content-Length', 0))
            post_data = handler.rfile.read(content_length)
            data = json.loads(post_data.decode('utf-8'))
            filename = data.get('filename')

            if not filename:
                return self._send_error(handler, "缺少文件名", 400)

            knowledge_dir = os.path.join(os.path.dirname(__file__), "..", "rag")
            file_path = os.path.join(knowledge_dir, filename)

            if not os.path.exists(file_path):
                return self._send_error(handler, f"文件不存在: {filename}", 404)

            os.remove(file_path)
            logger.info(f"知识库文件已删除: {filename}")

            self.reset_knowledge_loaded()

            return self._send_json_response(handler, {
                'success': True,
                'message': f'文件 "{filename}" 已删除'
            })
        except Exception as e:
            logger.error(f"删除知识库文件失败: {e}")
            return self._send_error(handler, f"删除失败: {str(e)}", 500)

    def _get_query_param(self, handler: BaseHTTPRequestHandler, param: str) -> str:
        """从 URL 获取查询参数"""
        if '?' in handler.path:
            query = handler.path.split('?', 1)[1]
            params = dict(p.split('=') for p in query.split('&') if '=' in p)
            return params.get(param, '')
        return ''

    def handle_get_knowledge_content(self, handler: BaseHTTPRequestHandler) -> int:
        """获取知识库文件内容"""
        try:
            filename = self._get_query_param(handler, 'filename')

            if not filename:
                return self._send_error(handler, "缺少文件名", 400)

            knowledge_dir = os.path.join(os.path.dirname(__file__), "..", "rag")
            file_path = os.path.join(knowledge_dir, filename)

            if not os.path.exists(file_path):
                return self._send_error(handler, f"文件不存在: {filename}", 404)

            with open(file_path, 'r', encoding='utf-8') as f:
                content = f.read()

            return self._send_json_response(handler, {
                'success': True,
                'content': content,
                'filename': filename
            })
        except UnicodeDecodeError:
            return self._send_error(handler, "文件编码错误，需要UTF-8编码", 400)
        except Exception as e:
            logger.error(f"获取知识库文件内容失败: {e}")
            return self._send_error(handler, f"获取文件内容失败: {str(e)}", 500)

    def handle_rebuild_knowledge_index(self, handler: BaseHTTPRequestHandler) -> int:
        """重建知识库索引"""
        try:
            self.reset_knowledge_loaded()
            self._ensure_knowledge_loaded()

            if not self.rag_system:
                return self._send_error(handler, "知识库系统初始化失败", 500)

            result = {
                'success': True,
                'message': '索引重建成功',
                'knowledge_chunks_count': len(self.rag_system.knowledge_chunks),
                'index_keywords_count': len(self.rag_system.index)
            }

            return self._send_json_response(handler, result)
        except Exception as e:
            logger.error(f"重建知识库索引失败: {e}")
            return self._send_error(handler, f"重建失败: {str(e)}", 500)