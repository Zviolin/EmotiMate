"""综合配置管理处理器 - 管理所有系统配置"""
import json
import shutil
from datetime import datetime
from pathlib import Path
from typing import Dict, Any, Optional

from core.utils.logger import logger
from core.config.base import SCRIPT_DIR
from core.config.server import get_server_config
from core.config.llm import get_llm_config_manager, LLMConfig, LLMConfigManager
from core.config.tts import get_tts_config_manager, TTSConfig
from core.config.vision import get_vision_config_manager, VisionConfig


class ConfigHandler:
    """综合配置管理处理器"""

    def __init__(self):
        from pathlib import Path
        self.config_dir = Path(SCRIPT_DIR) / "config"
        self.backup_dir = self.config_dir / "backups"
        self.rag_dir = Path(SCRIPT_DIR) / "rag"
        self.rag_config_file = self.config_dir / "rag_config.json"

        self.backup_dir.mkdir(parents=True, exist_ok=True)
        self._init_rag_config()

    def _init_rag_config(self):
        """初始化 RAG 配置"""
        if not self.rag_config_file.exists():
            default_config = {
                "enabled": True,
                "similarity_threshold": 0.7,
                "max_retrieved_chunks": 5,
                "chunk_size": 1000,
                "chunk_overlap": 100,
                "sources": []
            }
            self._save_rag_config(default_config)

    def _parse_json_body(self, handler) -> Dict[str, Any]:
        """解析 JSON 请求体"""
        try:
            content_length = int(handler.headers.get("Content-Length", 0))
            if content_length == 0:
                return {}
            body = handler.rfile.read(content_length).decode("utf-8")
            return json.loads(body)
        except Exception as e:
            logger.error(f"解析 JSON 失败：{e}")
            return {}

    def _send_cors_headers(self, handler):
        """发送 CORS 头"""
        handler.send_header("Access-Control-Allow-Origin", "*")
        handler.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        handler.send_header("Access-Control-Allow-Headers", "Content-Type")

    def _send_json_response(self, handler, data: Dict[str, Any], status_code: int = 200) -> int:
        """发送 JSON 响应"""
        response_body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        handler.send_response(status_code)
        handler.send_header("Content-Type", "application/json; charset=utf-8")
        handler.send_header("Content-Length", len(response_body))
        self._send_cors_headers(handler)
        handler.end_headers()
        handler.wfile.write(response_body)
        return len(response_body)

    def _send_error(self, handler, message: str, status_code: int = 400) -> int:
        """发送错误响应"""
        return self._send_json_response(
            handler,
            {"success": False, "error": message},
            status_code
        )

    # ==================== 服务器配置管理 ====================

    def handle_get_server_config(self, handler) -> int:
        """获取服务器配置"""
        try:
            server_config = get_server_config(str(self.config_dir))
            config_data = server_config.config.copy() if hasattr(server_config, 'config') else {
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

            return self._send_json_response(
                handler,
                {"success": True, "config": config_data}
            )
        except Exception as e:
            logger.error(f"获取服务器配置失败：{e}")
            return self._send_error(handler, str(e))

    def handle_update_server_config(self, handler) -> int:
        """更新服务器配置"""
        try:
            data = self._parse_json_body(handler)
            config_data = data.get("config", {})

            server_config_file = self.config_dir / "server_config.json"

            current_config = {}
            if server_config_file.exists():
                with open(server_config_file, "r", encoding="utf-8") as f:
                    current_config = json.load(f)

            def deep_update(target, source):
                for key, value in source.items():
                    if isinstance(value, dict) and isinstance(target.get(key), dict):
                        deep_update(target[key], value)
                    else:
                        target[key] = value

            deep_update(current_config, config_data)

            with open(server_config_file, "w", encoding="utf-8") as f:
                json.dump(current_config, f, ensure_ascii=False, indent=2)

            logger.info("服务器配置已更新")
            return self._send_json_response(
                handler,
                {"success": True, "message": "配置已更新", "config": current_config}
            )
        except Exception as e:
            logger.error(f"更新服务器配置失败：{e}")
            return self._send_error(handler, str(e))

    # ==================== LLM 配置管理 ====================

    def handle_get_llm_configs(self, handler) -> int:
        """获取 LLM 配置列表"""
        try:
            llm_manager = get_llm_config_manager()
            configs = llm_manager.get_all_configs()
            active_config = llm_manager.get_active_config()

            config_list = []
            for name, config in configs.items():
                config_dict = config.to_dict()
                config_dict["is_active"] = name == (active_config.name if active_config else None)
                config_list.append(config_dict)

            return self._send_json_response(
                handler,
                {
                    "success": True,
                    "configs": config_list,
                    "active_config": active_config.name if active_config else None,
                    "supported_models": list(LLMConfigManager.SUPPORTED_MODELS.items())
                }
            )
        except Exception as e:
            logger.error(f"获取 LLM 配置失败：{e}")
            return self._send_error(handler, str(e))

    def handle_add_llm_config(self, handler) -> int:
        """添加 LLM 配置"""
        try:
            data = self._parse_json_body(handler)

            required_fields = ["name", "api_key", "base_url", "model"]
            for field in required_fields:
                if field not in data:
                    return self._send_error(handler, f"缺少必填字段：{field}")

            llm_manager = get_llm_config_manager()

            if data["name"] in llm_manager.get_config_names():
                return self._send_error(handler, f"配置名称已存在：{data['name']}")

            config = LLMConfig(
                name=data["name"],
                api_key=data["api_key"],
                base_url=data["base_url"],
                model=data["model"],
                temperature=data.get("temperature", 0.7),
                max_tokens=data.get("max_tokens", 1000),
                timeout=data.get("timeout", 30)
            )

            llm_manager.add_config(config)

            logger.info(f"已添加 LLM 配置：{config.name}")
            return self._send_json_response(
                handler,
                {"success": True, "message": f"配置已添加：{config.name}"}
            )
        except Exception as e:
            logger.error(f"添加 LLM 配置失败：{e}")
            return self._send_error(handler, str(e))

    def handle_update_llm_config(self, handler) -> int:
        """更新 LLM 配置"""
        try:
            data = self._parse_json_body(handler)

            if "name" not in data:
                return self._send_error(handler, "缺少配置名称")

            llm_manager = get_llm_config_manager()
            old_config = llm_manager.get_config(data["name"])

            if not old_config:
                return self._send_error(handler, "配置不存在")

            new_config = LLMConfig(
                name=data["name"],
                api_key=data.get("api_key", old_config.api_key),
                base_url=data.get("base_url", old_config.base_url),
                model=data.get("model", old_config.model),
                temperature=data.get("temperature", old_config.temperature),
                max_tokens=data.get("max_tokens", old_config.max_tokens),
                timeout=data.get("timeout", old_config.timeout)
            )

            llm_manager.add_config(new_config)

            logger.info(f"已更新 LLM 配置：{new_config.name}")
            return self._send_json_response(
                handler,
                {"success": True, "message": f"配置已更新：{new_config.name}"}
            )
        except Exception as e:
            logger.error(f"更新 LLM 配置失败：{e}")
            return self._send_error(handler, str(e))

    def handle_set_active_llm_config(self, handler) -> int:
        """设置活动 LLM 配置"""
        try:
            data = self._parse_json_body(handler)

            if "name" not in data:
                return self._send_error(handler, "缺少配置名称")

            llm_manager = get_llm_config_manager()

            if not llm_manager.set_active_config(data["name"]):
                return self._send_error(handler, "配置不存在")

            logger.info(f"已设置活动 LLM 配置：{data['name']}")
            return self._send_json_response(
                handler,
                {"success": True, "message": f"已切换到配置：{data['name']}"}
            )
        except Exception as e:
            logger.error(f"设置活动 LLM 配置失败：{e}")
            return self._send_error(handler, str(e))

    def handle_delete_llm_config(self, handler) -> int:
        """删除 LLM 配置"""
        try:
            data = self._parse_json_body(handler)

            if "name" not in data:
                return self._send_error(handler, "缺少配置名称")

            llm_manager = get_llm_config_manager()

            if not llm_manager.remove_config(data["name"]):
                return self._send_error(handler, "配置不存在或无法删除")

            logger.info(f"已删除 LLM 配置：{data['name']}")
            return self._send_json_response(
                handler,
                {"success": True, "message": f"配置已删除：{data['name']}"}
            )
        except Exception as e:
            logger.error(f"删除 LLM 配置失败：{e}")
            return self._send_error(handler, str(e))

    # ==================== TTS 配置管理 ====================

    def handle_get_tts_configs(self, handler) -> int:
        """获取 TTS 配置列表"""
        try:
            tts_manager = get_tts_config_manager()
            configs = tts_manager.list_configs()
            active_config = tts_manager.get_active_config()

            return self._send_json_response(
                handler,
                {
                    "success": True,
                    "configs": configs,
                    "active_config": active_config.name if active_config else None,
                    "available_voices": tts_manager.get_available_voices(),
                    "emotion_presets": tts_manager.get_emotion_presets()
                }
            )
        except Exception as e:
            logger.error(f"获取 TTS 配置失败：{e}")
            return self._send_error(handler, str(e))

    def handle_add_tts_config(self, handler) -> int:
        """添加 TTS 配置"""
        try:
            data = self._parse_json_body(handler)

            if "name" not in data:
                return self._send_error(handler, "缺少配置名称")

            tts_manager = get_tts_config_manager()

            if data["name"] in tts_manager.configs:
                return self._send_error(handler, f"配置名称已存在：{data['name']}")

            config = TTSConfig(
                name=data["name"],
                voice=data.get("voice", "zh-CN-XiaoxiaoNeural"),
                rate=data.get("rate", "+0%"),
                pitch=data.get("pitch", "+0Hz"),
                volume=data.get("volume", "+0%"),
                emotion=data.get("emotion", "neutral"),
                output_dir=data.get("output_dir", "")
            )

            tts_manager.add_config(config)

            logger.info(f"已添加 TTS 配置：{config.name}")
            return self._send_json_response(
                handler,
                {"success": True, "message": f"配置已添加：{config.name}"}
            )
        except Exception as e:
            logger.error(f"添加 TTS 配置失败：{e}")
            return self._send_error(handler, str(e))

    def handle_set_active_tts_config(self, handler) -> int:
        """设置活动 TTS 配置"""
        try:
            data = self._parse_json_body(handler)

            if "name" not in data:
                return self._send_error(handler, "缺少配置名称")

            tts_manager = get_tts_config_manager()

            if not tts_manager.set_active_config(data["name"]):
                return self._send_error(handler, "配置不存在")

            logger.info(f"已设置活动 TTS 配置：{data['name']}")
            return self._send_json_response(
                handler,
                {"success": True, "message": f"已切换到配置：{data['name']}"}
            )
        except Exception as e:
            logger.error(f"设置活动 TTS 配置失败：{e}")
            return self._send_error(handler, str(e))

    def handle_delete_tts_config(self, handler) -> int:
        """删除 TTS 配置"""
        try:
            data = self._parse_json_body(handler)

            if "name" not in data:
                return self._send_error(handler, "缺少配置名称")

            tts_manager = get_tts_config_manager()

            if not tts_manager.delete_config(data["name"]):
                return self._send_error(handler, "配置不存在或无法删除")

            logger.info(f"已删除 TTS 配置：{data['name']}")
            return self._send_json_response(
                handler,
                {"success": True, "message": f"配置已删除：{data['name']}"}
            )
        except Exception as e:
            logger.error(f"删除 TTS 配置失败：{e}")
            return self._send_error(handler, str(e))

    # ==================== Vision 配置管理 ====================

    def handle_get_vision_configs(self, handler) -> int:
        """获取 Vision 配置列表"""
        try:
            vision_manager = get_vision_config_manager()
            # VisionConfigManager 没有 get_all_configs 方法，使用 list_configs
            configs_list = vision_manager.list_configs()
            active_config = vision_manager.get_active_config()

            # 构建完整的配置列表 (包含完整的配置信息)
            config_list = []
            for name, config_data in configs_list.items():
                full_config = vision_manager.get_config(name)
                if full_config:
                    config_dict = {
                        "name": full_config.name,
                        "detector_backend": full_config.detector_backend,
                        "skip_frames": full_config.skip_frames,
                        "buffer_size": full_config.buffer_size,
                        "required_persistence": full_config.required_persistence,
                        "confidence_threshold": full_config.confidence_threshold,
                        "enable_enhancement": full_config.enable_enhancement,
                        "asr": full_config.asr,
                        "emotion_summary": full_config.emotion_summary,
                        "is_active": name == (active_config.name if active_config else None)
                    }
                    config_list.append(config_dict)

            return self._send_json_response(
                handler,
                {
                    "success": True,
                    "configs": config_list,
                    "active_config": active_config.name if active_config else None
                }
            )
        except Exception as e:
            logger.error(f"获取 Vision 配置失败：{e}")
            return self._send_error(handler, str(e))

    def handle_set_active_vision_config(self, handler) -> int:
        """设置活动 Vision 配置"""
        try:
            data = self._parse_json_body(handler)

            if "name" not in data:
                return self._send_error(handler, "缺少配置名称")

            vision_manager = get_vision_config_manager()

            if not hasattr(vision_manager, 'set_active_config'):
                return self._send_error(handler, "配置管理功能不可用")

            if not vision_manager.set_active_config(data["name"]):
                return self._send_error(handler, "配置不存在")

            logger.info(f"已设置活动 Vision 配置：{data['name']}")
            return self._send_json_response(
                handler,
                {"success": True, "message": f"已切换到配置：{data['name']}"}
            )
        except Exception as e:
            logger.error(f"设置活动 Vision 配置失败：{e}")
            return self._send_error(handler, str(e))

    # ==================== RAG/知识库配置管理 ====================

    def _load_rag_config(self) -> Dict[str, Any]:
        """加载 RAG 配置"""
        if self.rag_config_file.exists():
            with open(self.rag_config_file, "r", encoding="utf-8") as f:
                return json.load(f)
        return {}

    def _save_rag_config(self, config: Dict[str, Any]):
        """保存 RAG 配置"""
        with open(self.rag_config_file, "w", encoding="utf-8") as f:
            json.dump(config, f, ensure_ascii=False, indent=2)

    def handle_get_rag_config(self, handler) -> int:
        """获取 RAG 配置"""
        try:
            config = self._load_rag_config()

            file_list = []
            total_size = 0
            if self.rag_dir.exists():
                for file_path in self.rag_dir.iterdir():
                    if file_path.is_file():
                        stat = file_path.stat()
                        file_list.append({
                            "name": file_path.name,
                            "size": stat.st_size,
                            "modified_at": datetime.fromtimestamp(stat.st_mtime).isoformat(),
                            "type": file_path.suffix[1:] if file_path.suffix else "txt"
                        })
                        total_size += stat.st_size

            return self._send_json_response(
                handler,
                {
                    "success": True,
                    "config": config,
                    "files": file_list,
                    "stats": {
                        "total_files": len(file_list),
                        "total_size": total_size,
                        "enabled": config.get("enabled", True)
                    }
                }
            )
        except Exception as e:
            logger.error(f"获取 RAG 配置失败：{e}")
            return self._send_error(handler, str(e))

    def handle_update_rag_config(self, handler) -> int:
        """更新 RAG 配置"""
        try:
            data = self._parse_json_body(handler)
            config_updates = data.get("config", {})

            current_config = self._load_rag_config()
            current_config.update(config_updates)

            self._save_rag_config(current_config)

            logger.info("RAG 配置已更新")
            return self._send_json_response(
                handler,
                {"success": True, "message": "配置已更新", "config": current_config}
            )
        except Exception as e:
            logger.error(f"更新 RAG 配置失败：{e}")
            return self._send_error(handler, str(e))

    def handle_delete_rag_file(self, handler) -> int:
        """删除 RAG 文件"""
        try:
            data = self._parse_json_body(handler)
            filename = data.get("filename")

            if not filename:
                return self._send_error(handler, "缺少文件名")

            file_path = self.rag_dir / filename

            if not file_path.exists():
                return self._send_error(handler, "文件不存在")

            file_path.unlink()

            logger.info(f"已删除 RAG 文件：{filename}")
            return self._send_json_response(
                handler,
                {"success": True, "message": f"文件已删除：{filename}"}
            )
        except Exception as e:
            logger.error(f"删除 RAG 文件失败：{e}")
            return self._send_error(handler, str(e))

    def handle_upload_rag_file(self, handler) -> int:
        """上传 RAG 文件"""
        try:
            content_type = handler.headers.get('Content-Type', '')
            if not content_type.startswith('multipart/form-data'):
                return self._send_error(handler, "无效的内容类型，需要 multipart/form-data")

            boundary = content_type.split('=')[1] if '=' in content_type else None
            if not boundary:
                return self._send_error(handler, "无法解析 multipart boundary")

            content_length = int(handler.headers.get('Content-Length', 0))
            if content_length == 0:
                return self._send_error(handler, "请求体为空")

            body = handler.rfile.read(content_length)
            parts = body.split(b'--' + boundary.encode())

            file_content = None
            filename = None

            for part in parts:
                if b'Content-Disposition' in part:
                    lines = part.split(b'\r\n')
                    for i, line in enumerate(lines):
                        line_str = line.decode('utf-8', errors='ignore')
                        if 'filename="' in line_str:
                            import re
                            match = re.search(r'filename="([^"]+)"', line_str)
                            if match:
                                filename = match.group(1)
                            content_start = i + 2
                            if content_start < len(lines):
                                file_content = b'\r\n'.join(lines[content_start:]).strip()
                            break

            if file_content is None or not filename:
                return self._send_error(handler, "未找到文件内容")

            # 验证文件类型 - 仅允许.md 格式
            if not filename.lower().endswith('.md'):
                return self._send_error(handler, "仅支持 Markdown(.md) 格式文件")

            # 保存文件
            file_path = self.rag_dir / filename
            
            try:
                text_content = file_content.decode('utf-8')
                with open(file_path, 'w', encoding='utf-8') as f:
                    f.write(text_content)
            except UnicodeDecodeError:
                return self._send_error(handler, "文件编码错误，需要 UTF-8 格式")

            logger.info(f"已上传 RAG 文件：{filename}")
            return self._send_json_response(
                handler,
                {
                    "success": True,
                    "message": f"文件已上传：{filename}",
                    "filename": filename,
                    "size": len(file_content)
                }
            )
        except Exception as e:
            logger.error(f"上传 RAG 文件失败：{e}")
            return self._send_error(handler, str(e))

    def handle_list_backups(self, handler) -> int:
        """列出配置备份"""
        try:
            backups = []
            if self.backup_dir.exists():
                for backup_file in self.backup_dir.glob("*.json"):
                    stat = backup_file.stat()
                    backups.append({
                        "name": backup_file.name,
                        "size": stat.st_size,
                        "created_at": datetime.fromtimestamp(stat.st_ctime).isoformat()
                    })

            return self._send_json_response(
                handler,
                {"success": True, "backups": backups}
            )
        except Exception as e:
            logger.error(f"列出备份失败：{e}")
            return self._send_error(handler, str(e))

    def handle_create_backup(self, handler) -> int:
        """创建配置备份"""
        try:
            timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
            backup_file = self.backup_dir / f"config_backup_{timestamp}.json"

            # 复制所有配置文件
            backup_data = {
                "llm": {},
                "tts": {},
                "vision": {},
                "server": {},
                "rag": {}
            }

            # 备份 LLM 配置
            llm_config_file = self.config_dir / "llm_config.json"
            if llm_config_file.exists():
                with open(llm_config_file, "r", encoding="utf-8") as f:
                    backup_data["llm"] = json.load(f)

            # 备份 TTS 配置
            tts_config_file = self.config_dir / "tts_config.json"
            if tts_config_file.exists():
                with open(tts_config_file, "r", encoding="utf-8") as f:
                    backup_data["tts"] = json.load(f)

            # 备份 Vision 配置
            vision_config_file = self.config_dir / "vision_config.json"
            if vision_config_file.exists():
                with open(vision_config_file, "r", encoding="utf-8") as f:
                    backup_data["vision"] = json.load(f)

            # 备份服务器配置
            server_config_file = self.config_dir / "server_config.json"
            if server_config_file.exists():
                with open(server_config_file, "r", encoding="utf-8") as f:
                    backup_data["server"] = json.load(f)

            # 备份 RAG 配置
            backup_data["rag"] = self._load_rag_config()

            # 保存备份
            with open(backup_file, "w", encoding="utf-8") as f:
                json.dump(backup_data, f, ensure_ascii=False, indent=2)

            logger.info(f"已创建配置备份：{backup_file.name}")
            return self._send_json_response(
                handler,
                {"success": True, "message": f"备份已创建：{backup_file.name}"}
            )
        except Exception as e:
            logger.error(f"创建备份失败：{e}")
            return self._send_error(handler, str(e))

    def handle_restore_backup(self, handler) -> int:
        """恢复配置备份"""
        try:
            data = self._parse_json_body(handler)
            backup_name = data.get("backup_name")

            if not backup_name:
                return self._send_error(handler, "缺少备份名称")

            backup_file = self.backup_dir / backup_name
            if not backup_file.exists():
                return self._send_error(handler, f"备份文件不存在：{backup_name}")

            with open(backup_file, "r", encoding="utf-8") as f:
                backup_data = json.load(f)

            # 恢复各个配置文件
            if "llm" in backup_data:
                with open(self.config_dir / "llm_config.json", "w", encoding="utf-8") as f:
                    json.dump(backup_data["llm"], f, ensure_ascii=False, indent=2)

            if "tts" in backup_data:
                with open(self.config_dir / "tts_config.json", "w", encoding="utf-8") as f:
                    json.dump(backup_data["tts"], f, ensure_ascii=False, indent=2)

            if "vision" in backup_data:
                with open(self.config_dir / "vision_config.json", "w", encoding="utf-8") as f:
                    json.dump(backup_data["vision"], f, ensure_ascii=False, indent=2)

            if "server" in backup_data:
                with open(self.config_dir / "server_config.json", "w", encoding="utf-8") as f:
                    json.dump(backup_data["server"], f, ensure_ascii=False, indent=2)

            if "rag" in backup_data:
                self._save_rag_config(backup_data["rag"])

            logger.info(f"已从备份恢复：{backup_name}")
            return self._send_json_response(
                handler,
                {"success": True, "message": f"已从备份恢复：{backup_name}"}
            )
        except Exception as e:
            logger.error(f"恢复备份失败：{e}")
            return self._send_error(handler, str(e))

    def handle_delete_backup(self, handler) -> int:
        """删除配置备份"""
        try:
            data = self._parse_json_body(handler)
            backup_name = data.get("backup_name")

            if not backup_name:
                return self._send_error(handler, "缺少备份名称")

            backup_file = self.backup_dir / backup_name
            if not backup_file.exists():
                return self._send_error(handler, f"备份文件不存在：{backup_name}")

            backup_file.unlink()

            logger.info(f"已删除备份：{backup_name}")
            return self._send_json_response(
                handler,
                {"success": True, "message": f"备份已删除：{backup_name}"}
            )
        except Exception as e:
            logger.error(f"删除备份失败：{e}")
            return self._send_error(handler, str(e))


# 配置处理器单例
_config_handler: Optional[ConfigHandler] = None


def get_config_handler() -> ConfigHandler:
    """获取配置处理器单例"""
    global _config_handler
    if _config_handler is None:
        _config_handler = ConfigHandler()
    return _config_handler
