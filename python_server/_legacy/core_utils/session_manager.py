"""会话管理器 - 处理对话历史的存储和加载"""
import json
import os
import re
import shutil
import uuid
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional, Any, Tuple

from core.utils.logger import logger


class SessionManager:
    """会话管理器"""

    def __init__(self):
        self.sessions_dir = os.path.join(os.path.dirname(__file__), "..", "..", "config", "sessions")
        self.output_dir = Path(__file__).parent.parent.parent / "output"
        os.makedirs(self.sessions_dir, exist_ok=True)
    
    def create_session(self, config_name: str = "") -> str:
        """创建新会话"""
        os.makedirs(self.sessions_dir, exist_ok=True)
        session_id = str(uuid.uuid4())
        session_data = {
            "session_id": session_id,
            "created_at": datetime.now().isoformat(),
            "updated_at": datetime.now().isoformat(),
            "config_name": config_name,
            "messages": []
        }

        self._save_session(session_id, session_data)
        logger.info(f"Created new session: {session_id}")
        return session_id
    
    def load_session(self, session_id: str) -> Optional[Dict[str, Any]]:
        """加载会话"""
        session_file = os.path.join(self.sessions_dir, f"{session_id}.json")
        if not os.path.exists(session_file):
            logger.warning(f"Session not found: {session_id}")
            return None
        
        try:
            with open(session_file, "r", encoding="utf-8") as f:
                session_data = json.load(f)
            logger.info(f"Loaded session: {session_id}")
            return session_data
        except Exception as e:
            logger.error(f"Failed to load session {session_id}: {e}")
            return None
    
    def save_session(self, session_id: str, messages: List[Dict[str, Any]], config_name: str = "", qa_id: str = None) -> bool:
        """保存会话"""
        session_data = self.load_session(session_id)
        if not session_data:
            return False
        
        # 为每个消息添加唯一序号和qa_id，保留所有现有字段
        processed_messages = []
        qa_pair_count = 0  # 问答对计数
        
        for i, msg in enumerate(messages):
            msg_copy = msg.copy()
            
            # 添加索引
            msg_copy["index"] = i
            
            # 处理消息ID
            if "id" not in msg_copy:
                msg_copy["id"] = f"{session_id}_{i:04d}"
            
            # 处理用户和助手消息配对
            if msg_copy["role"] == "user":
                # 用户消息开始新的问答对
                qa_pair_count += 1
            
            # 给每条消息添加qa_id
            if qa_id:
                # 有指定qa_id的话直接用
                msg_copy["qa_id"] = qa_id
            else:
                # 否则根据当前问答对创建
                msg_copy["qa_id"] = f"{session_id}_qa{qa_pair_count:02d}"
            
            # 清理助手消息中的情感标签（在content字段中）
            if msg_copy["role"] == "assistant" and "content" in msg_copy:
                msg_copy["content"] = re.sub(r'^（.+?）', '', msg_copy["content"]).strip()

            if msg_copy["role"] == "assistant":
                if "qa_folder" in msg_copy:
                    msg_copy["qa_folder"] = msg_copy["qa_folder"]
                else:
                    msg_copy.pop("qa_folder", None)
                msg_copy.pop("audio_url", None)
                msg_copy.pop("expression_url", None)
                msg_copy.pop("audio_data", None)
                msg_copy.pop("audio_format", None)

            processed_messages.append(msg_copy)
        
        session_data["messages"] = processed_messages
        session_data["updated_at"] = datetime.now().isoformat()
        if config_name:
            session_data["config_name"] = config_name
        
        return self._save_session(session_id, session_data)
    
    def list_sessions(self) -> List[Dict[str, Any]]:
        """列出所有会话"""
        sessions = []
        for filename in os.listdir(self.sessions_dir):
            if filename.endswith(".json"):
                session_id = filename[:-5]  # 移除 .json 后缀
                session_data = self.load_session(session_id)
                if session_data:
                    sessions.append({
                        "session_id": session_data["session_id"],
                        "created_at": session_data["created_at"],
                        "updated_at": session_data["updated_at"],
                        "config_name": session_data.get("config_name", ""),
                        "message_count": len(session_data.get("messages", [])),
                        "name": session_data.get("name", "")
                    })
        
        # 按更新时间排序
        sessions.sort(key=lambda x: x["updated_at"], reverse=True)
        return sessions
    
    def delete_session(self, session_id: str) -> Tuple[bool, str]:
        """删除会话及其所有相关文件
        
        Returns:
            (成功与否, 详细信息字符串
        """
        session_file = os.path.join(self.sessions_dir, f"{session_id}.json")
        session_exists = os.path.exists(session_file)
        
        # 先尝试加载会话数据（在删除前，这样我们可以找到相关 output）
        session_data = self.load_session(session_id) if session_exists else None
        
        # 查找所有可能相关的 output 目录
        output_dirs_to_delete = []
        
        # 1. 首先检查直接匹配的目录名
        if (self.output_dir / session_id).exists():
            output_dirs_to_delete.append(self.output_dir / session_id)
        
        # 2. 检查是否有 chat_ 开头的目录或者其他可能关联的目录
        if self.output_dir.exists():
            for dir_item in self.output_dir.iterdir():
                if dir_item.is_dir():
                    dir_name = dir_item.name
                    
                    # 如果目录名是 chat_ 开头的，或者是 default，我们尝试关联
                    if dir_name.startswith('chat_') or dir_name == 'default':
                        # 检查目录下是否有内容，并且这个会话是否存在
                        if session_data:
                            # 如果会话有数据，我们就认为这个目录可能相关
                            output_dirs_to_delete.append(dir_item)
        
        # 去重，避免重复删除
        output_dirs_to_delete = list(set(output_dirs_to_delete))
        
        deleted_items = []
        errors = []
        
        # === 第一阶段：备份（简单备份以便回滚）
        backup_session_file = None
        backup_output_dirs = []
        try:
            if session_exists:
                backup_session_file = f"{session_file}.backup"
                shutil.copy(session_file, backup_session_file)
                deleted_items.append("session_file")
            
            # 备份所有找到的输出目录
            for output_dir in output_dirs_to_delete:
                backup_dir = f"{output_dir}.backup"
                if Path(backup_dir).exists():
                    shutil.rmtree(backup_dir)
                shutil.move(str(output_dir), backup_dir)
                backup_output_dirs.append((output_dir, backup_dir))
                deleted_items.append(f"output_dir:{output_dir.name}")
                logger.info(f"Created backup for output: {output_dir}")
        except Exception as e:
            logger.warning(f"Backup failed: {e}")
        
        # === 第二阶段：正式删除
        try:
            # 1. 删除会话文件
            if session_exists:
                os.remove(session_file)
                logger.info(f"Deleted session file: {session_id}")
            
            # 2. 删除所有相关的输出目录
            for output_dir in output_dirs_to_delete:
                if output_dir.exists():
                    shutil.rmtree(output_dir)
                    logger.info(f"Deleted output directory: {output_dir}")
            
            result_msg = f"会话 {session_id} 删除成功"
            if deleted_items:
                result_msg += f"，已删除内容: {', '.join(deleted_items)}"
            
            return True, result_msg
            
        except Exception as e:
            # === 第三阶段：尝试回滚
            error_msg = f"删除会话 {session_id} 失败: {str(e)}"
            logger.error(error_msg)
            
            try:
                if backup_session_file and os.path.exists(backup_session_file):
                    shutil.copy(backup_session_file, session_file)
                    logger.info(f"Rolled back session file: {session_id}")
                
                for output_dir, backup_dir in backup_output_dirs:
                    if Path(backup_dir).exists():
                        if output_dir.exists():
                            shutil.rmtree(output_dir)
                        shutil.move(backup_dir, str(output_dir))
                        logger.info(f"Rolled back output directory: {output_dir}")
                
                return False, f"{error_msg}（已回滚）"
            except Exception as rollback_error:
                logger.error(f"回滚失败: {str(rollback_error)}")
                return False, f"{error_msg}（回滚也失败）"
        finally:
            # === 清理备份文件
            try:
                if backup_session_file and os.path.exists(backup_session_file):
                    os.remove(backup_session_file)
                for _, backup_dir in backup_output_dirs:
                    if Path(backup_dir).exists():
                        shutil.rmtree(backup_dir)
            except Exception:
                pass
    
    def delete_qa(self, session_id: str, qa_id: str) -> Tuple[bool, str]:
        """删除单个问答及其相关文件
        
        Args:
            session_id: 会话ID
            qa_id: 消息ID或qa_id
            
        Returns:
            (成功与否, 详细信息字符串)
        """
        session_data = self.load_session(session_id)
        if not session_data:
            return False, "会话不存在"
        
        # 解析qa_id获取索引
        message_index = None
        target_qa_id = qa_id  # 默认直接使用
        
        if "_" in qa_id:
            try:
                # 尝试解析为 {sessionId}_{index} 格式
                parts = qa_id.split("_")
                if len(parts) >= 2 and parts[-1].isdigit():
                    message_index = int(parts[-1])
            except ValueError:
                pass
        
        messages = session_data.get("messages", [])
        deleted_items = []
        
        # 获取要删除的消息及其对应的qa_id
        if message_index is not None and message_index < len(messages):
            target_msg = messages[message_index]
            target_qa_id = target_msg.get("qa_id", target_qa_id)
        
        # === 第一阶段：备份 ===
        backup_session_data = None
        try:
            backup_session_data = json.dumps(session_data, ensure_ascii=False)
        except Exception as e:
            logger.warning(f"Backup failed: {e}")
        
        # === 第二阶段：正式删除 ===
        try:
            # 删除对应的音频和表情文件
            output_path = Path(__file__).parent.parent / "output"
            
            # 查找所有可能的匹配文件夹
            qa_dirs_to_check = []
            
            # 1. 查找所有可能关联的output目录
            if output_path.exists():
                for chat_dir in output_path.iterdir():
                    if chat_dir.is_dir():
                        # 在每个output目录下查找匹配的qa文件夹
                        for qa_dir in chat_dir.iterdir():
                            if qa_dir.is_dir():
                                # 检查是否包含target_qa_id或者是qa_开头且名字匹配
                                qa_dir_name = qa_dir.name
                                if (qa_dir_name == target_qa_id or 
                                    qa_dir_name.startswith("qa_") and target_qa_id in qa_dir_name or
                                    target_qa_id in qa_dir_name):
                                    qa_dirs_to_check.append(qa_dir)
                        # 也检查一下直接在session_id目录下的qa文件夹
                        session_dir = chat_dir / session_id
                        if session_dir.exists():
                            for qa_dir in session_dir.iterdir():
                                if qa_dir.is_dir():
                                    qa_dir_name = qa_dir.name
                                    if (qa_dir_name == target_qa_id or 
                                        qa_dir_name.startswith("qa_") and target_qa_id in qa_dir_name or
                                        target_qa_id in qa_dir_name):
                                        qa_dirs_to_check.append(qa_dir)
            
            # 去重
            qa_dirs_to_check = list(set(qa_dirs_to_check))
            
            # 删除找到的qa目录
            for qa_dir in qa_dirs_to_check:
                try:
                    shutil.rmtree(qa_dir)
                    deleted_items.append(f"问答文件夹: {qa_dir.name}")
                    logger.info(f"删除了问答文件夹: {qa_dir}")
                except Exception as e:
                    logger.warning(f"删除问答文件夹失败: {e}")
            
            # 删除对应的消息
            original_len = len(messages)
            
            # 查找要删除的消息索引
            msg_indices_to_remove = []
            for i, msg in enumerate(messages):
                # 如果有message_index，只删对应的那条
                if message_index is not None:
                    if i == message_index:
                        msg_indices_to_remove.append(i)
                else:
                    # 否则，删除所有匹配qa_id的消息
                    if msg.get("qa_id") == target_qa_id:
                        msg_indices_to_remove.append(i)
            
            # 创建新的消息列表，跳过要删除的
            new_messages = []
            for i, msg in enumerate(messages):
                if i not in msg_indices_to_remove:
                    new_messages.append(msg)
            
            # 更新消息索引
            for i, msg in enumerate(new_messages):
                msg["index"] = i
                msg["id"] = f"{session_id}_{i:04d}"
            
            session_data["messages"] = new_messages
            session_data["updated_at"] = datetime.now().isoformat()
            
            save_success = self._save_session(session_id, session_data)
            if not save_success:
                error_msg = "保存会话失败"
                logger.error(error_msg)
                return False, error_msg
            
            result_msg = f"消息删除成功"
            if original_len != len(new_messages):
                result_msg += f"，移除了 {original_len - len(new_messages)} 条消息"
            if deleted_items:
                result_msg += f"，已删除: {', '.join(deleted_items)}"
            
            return True, result_msg
            
        except Exception as e:
            error_msg = f"删除消息失败: {str(e)}"
            logger.error(error_msg)
            
            try:
                if backup_session_data:
                    self._save_session(session_id, json.loads(backup_session_data))
                    logger.info(f"Rolled back session: {session_id}")
                
                return False, f"{error_msg}（已回滚）"
            except Exception as rollback_error:
                logger.error(f"回滚失败: {str(rollback_error)}")
                return False, f"{error_msg}（回滚也失败）"
        finally:
            pass
    
    def update_session_name(self, session_id: str, name: str) -> bool:
        """更新会话名称"""
        session_data = self.load_session(session_id)
        if not session_data:
            return False

        session_data["name"] = name
        session_data["updated_at"] = datetime.now().isoformat()
        return self._save_session(session_id, session_data)

    def rollback_session(self, session_id: str) -> Tuple[bool, str]:
        """回滚会话到上一次对话
        
        Returns:
            (成功与否, 详细信息字符串)
        """
        session_data = self.load_session(session_id)
        if not session_data:
            return False, "会话不存在"

        messages = session_data.get("messages", [])
        original_len = len(messages)
        
        if original_len < 2:
            if original_len == 1 and messages[0].get("role") == "user":
                messages.pop()
            session_data["messages"] = messages
            session_data["updated_at"] = datetime.now().isoformat()
            if self._save_session(session_id, session_data):
                return True, f"回滚成功，剩余0条消息"
            else:
                return False, "保存会话失败"
        
        # 查找最后一个问答对应的qa_id
        qa_id_to_delete = None
        
        # === 备份 ===
        backup_session_file = os.path.join(self.sessions_dir, f"{session_id}.json.backup")
        try:
            shutil.copy(os.path.join(self.sessions_dir, f"{session_id}.json"), backup_session_file)
        except Exception:
            pass
        
        deleted_qa_ids = []
        
        try:
            # 查找最后一个问答对应的qa_id
            # 这里假设最后一个assistant消息可能包含qa_id信息
            # 从后往前遍历消息，查找可能关联的qa_id
            # 先尝试删除最后一个问答的输出
            if messages[-1].get("role") == "assistant" and messages[-2].get("role") == "user":
                # 尝试从最后两条消息来查找关联的qa_id
                # 查找是否有qa_id相关的标记
                # 尝试查找会话最后一个问答的输出目录
                session_output_dir = self.output_dir / session_id
                if session_output_dir.exists():
                    qa_dirs = sorted([d for d in session_output_dir.iterdir() if d.is_dir()], 
                                    key=lambda x: os.path.getmtime(x) if x.exists() else 0, reverse=True)
                    if qa_dirs:
                        qa_id_to_delete = qa_dirs[0].name
                        deleted_qa_ids.append(qa_id_to_delete)
                
                messages.pop()
                messages.pop()
            elif messages[-1].get("role") == "user":
                messages.pop()
            
            session_data["messages"] = messages
            session_data["updated_at"] = datetime.now().isoformat()
            if not self._save_session(session_id, session_data):
                # 尝试回滚
                if os.path.exists(backup_session_file):
                    shutil.copy(backup_session_file, os.path.join(self.sessions_dir, f"{session_id}.json"))
                return False, "保存会话失败"
            
            # === 删除最后一个问答的输出文件
            if qa_id_to_delete:
                qa_dir = session_output_dir / qa_id_to_delete
                if qa_dir.exists():
                    try:
                        shutil.rmtree(qa_dir)
                        logger.info(f"Deleted QA directory: {qa_dir}")
                    except Exception as e:
                        logger.warning(f"Failed to delete QA directory: {e}")
            
            result_msg = f"回滚成功，剩余 {len(messages)} 条消息"
            if deleted_qa_ids:
                result_msg += f"，已删除问答输出: {', '.join(deleted_qa_ids)}"
            
            return True, result_msg
            
        except Exception as e:
            error_msg = f"回滚失败: {str(e)}"
            logger.error(error_msg)
            
            try:
                if os.path.exists(backup_session_file):
                    shutil.copy(backup_session_file, os.path.join(self.sessions_dir, f"{session_id}.json"))
                    logger.info(f"Rolled back session file: {session_id}")
                return False, f"{error_msg}（已回滚）"
            except Exception as rollback_error:
                logger.error(f"回滚也失败: {str(rollback_error)}")
                return False, f"{error_msg}（回滚也失败）"
        finally:
            if os.path.exists(backup_session_file):
                os.remove(backup_session_file)
    
    def _save_session(self, session_id: str, session_data: Dict[str, Any]) -> bool:
        """保存会话到文件"""
        os.makedirs(self.sessions_dir, exist_ok=True)
        session_file = os.path.join(self.sessions_dir, f"{session_id}.json")
        try:
            with open(session_file, "w", encoding="utf-8") as f:
                json.dump(session_data, f, ensure_ascii=False, indent=2)
            return True
        except Exception as e:
            logger.error(f"Failed to save session {session_id}: {e}")
            return False

    def cleanup_old_sessions(self, days: int = 30) -> Tuple[int, int]:
        """清理旧会话（可选维护功能）
        
        Args:
            days: 天数阈值，超过此天数的会话会被清理
            
        Returns:
            (清理数量, 失败数量)
        """
        cutoff = datetime.now().timestamp() - days * 24 * 3600
        cleaned_count = 0
        failed_count = 0
        
        for filename in os.listdir(self.sessions_dir):
            if filename.endswith(".json"):
                session_id = filename[:-5]
                try:
                    file_path = os.path.join(self.sessions_dir, filename)
                    mtime = os.path.getmtime(file_path)
                    if mtime < cutoff:
                        success, _ = self.delete_session(session_id)
                        if success:
                            cleaned_count += 1
                        else:
                            failed_count += 1
                except Exception as e:
                    logger.error(f"处理会话 {session_id} 失败: {e}")
                    failed_count += 1
        
        return cleaned_count, failed_count

# 全局会话管理器实例
session_manager = SessionManager()
