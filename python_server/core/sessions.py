"""会话数据模型与存储。

设计要点（对比旧实现）：
- 旧 SessionManager.list_sessions() 对每个文件做一次 load_session()，N 个会话 = N 次 JSON 解析
- 新实现维护内存索引，list 为 O(N) 内存遍历，零文件 IO
- 热会话常驻 LRU 缓存，连续对话不重复读盘
- 落盘用原子写（临时文件 + rename），避免半截文件
"""

from __future__ import annotations

import json
import os
import threading
import uuid
from collections import OrderedDict
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any

from core.errors import NotFound
from core.settings import get_settings


@dataclass
class Message:
    role: str
    content: str
    index: int = 0
    id: str = ""
    qa_id: str = ""
    qa_folder: str = ""
    total_sentences: int = 0

    def to_dict(self) -> dict[str, Any]:
        return {
            "role": self.role,
            "content": self.content,
            "index": self.index,
            "id": self.id,
            "qa_id": self.qa_id,
            "qa_folder": self.qa_folder,
            "total_sentences": self.total_sentences,
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> Message:
        return cls(
            role=data.get("role", "user"),
            content=data.get("content", ""),
            index=data.get("index", 0),
            id=data.get("id", ""),
            qa_id=data.get("qa_id", ""),
            qa_folder=data.get("qa_folder", ""),
            total_sentences=data.get("total_sentences", 0),
        )


@dataclass
class Session:
    session_id: str
    created_at: str = field(default_factory=lambda: datetime.now().isoformat())
    updated_at: str = field(default_factory=lambda: datetime.now().isoformat())
    config_name: str = ""
    name: str = ""
    messages: list[Message] = field(default_factory=list)

    def append(self, role: str, content: str) -> Message:
        """追加一条消息，O(1)。"""
        idx = len(self.messages)
        qa_no = sum(1 for m in self.messages if m.role == "user") + (1 if role == "user" else 0)
        msg = Message(
            role=role,
            content=content,
            index=idx,
            id=f"{self.session_id}_{idx:04d}",
            qa_id=f"{self.session_id}_qa{qa_no:02d}",
        )
        self.messages.append(msg)
        self.updated_at = datetime.now().isoformat()
        return msg

    def history_for_llm(self, max_turns: int) -> list[dict[str, str]]:
        """构造发给 LLM 的消息列表，按轮数裁剪。

        一轮 = 一条 user + 一条 assistant。超出 max_turns 时从最早的开始丢，
        保证 prompt 长度有上界，长对话不会无限膨胀。
        """
        limit = max_turns * 2
        recent = self.messages[-limit:] if limit and len(self.messages) > limit else self.messages
        return [{"role": m.role, "content": m.content} for m in recent]

    def to_dict(self) -> dict[str, Any]:
        return {
            "session_id": self.session_id,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
            "config_name": self.config_name,
            "name": self.name,
            "messages": [m.to_dict() for m in self.messages],
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> Session:
        return cls(
            session_id=data["session_id"],
            created_at=data.get("created_at", ""),
            updated_at=data.get("updated_at", ""),
            config_name=data.get("config_name", ""),
            name=data.get("name", ""),
            messages=[Message.from_dict(m) for m in data.get("messages", [])],
        )

    def summary(self) -> dict[str, Any]:
        return {
            "session_id": self.session_id,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
            "config_name": self.config_name,
            "name": self.name,
            "message_count": len(self.messages),
        }


class FileSessionStore:
    """本地文件持久化：每个会话一个 JSON 文件，原子写。"""

    def __init__(self, directory: Path):
        self._dir = directory
        self._dir.mkdir(parents=True, exist_ok=True)

    def load_index(self) -> dict[str, dict[str, Any]]:
        """一次扫描建立索引，只读每个文件一次。"""
        index: dict[str, dict[str, Any]] = {}
        for path in self._dir.glob("*.json"):
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                continue
            sid = data.get("session_id") or path.stem
            index[sid] = {
                "session_id": sid,
                "created_at": data.get("created_at", ""),
                "updated_at": data.get("updated_at", ""),
                "config_name": data.get("config_name", ""),
                "name": data.get("name", ""),
                "message_count": len(data.get("messages", [])),
            }
        return index

    def load(self, session_id: str) -> Session | None:
        path = self._dir / f"{session_id}.json"
        if not path.exists():
            return None
        try:
            return Session.from_dict(json.loads(path.read_text(encoding="utf-8")))
        except (OSError, json.JSONDecodeError, KeyError, TypeError):
            return None

    def write(self, session: Session) -> None:
        path = self._dir / f"{session.session_id}.json"
        tmp = path.with_suffix(".json.tmp")
        payload = json.dumps(session.to_dict(), ensure_ascii=False, indent=2)
        tmp.write_text(payload, encoding="utf-8")
        os.replace(tmp, path)  # 原子替换

    def delete(self, session_id: str) -> bool:
        path = self._dir / f"{session_id}.json"
        if not path.exists():
            return False
        path.unlink()
        return True


class SessionRepository:
    """会话仓储：内存索引 + LRU 缓存 + 可插拔持久化（文件 / MySQL）+ 可选 Redis 缓存。

    store 需实现 load_index / load / write / delete；
    cache 需实现 get_session / set_session / delete_session / get_index / set_index / delete_index。
    两者都为 None 时退回本地文件存储（本地开发默认）。
    """

    def __init__(
        self,
        sessions_dir: Path | None = None,
        cache_size: int = 128,
        store: Any | None = None,
        cache: Any | None = None,
    ):
        self._store = (
            store
            if store is not None
            else FileSessionStore(sessions_dir or get_settings().sessions_dir)
        )
        self._cache_backend = cache
        self._cache_size = cache_size
        self._cache: OrderedDict[str, Session] = OrderedDict()
        self._lock = threading.RLock()
        self._index: dict[str, dict[str, Any]] | None = None
        self._sorted: list[dict[str, Any]] | None = None

    # ---------- 索引 ----------

    @property
    def store_name(self) -> str:
        return type(self._store).__name__

    @property
    def cache_name(self) -> str:
        return type(self._cache_backend).__name__ if self._cache_backend is not None else "none"

    def _load_index(self) -> dict[str, dict[str, Any]]:
        if self._cache_backend is not None:
            cached = self._cache_backend.get_index()
            if isinstance(cached, dict):
                return cached
        index = self._store.load_index()
        if self._cache_backend is not None:
            self._cache_backend.set_index(index)
        return index

    @property
    def index(self) -> dict[str, dict[str, Any]]:
        with self._lock:
            if self._index is None:
                self._index = self._load_index()
            return self._index

    def invalidate_index(self) -> None:
        with self._lock:
            self._index = None
            self._sorted = None
            if self._cache_backend is not None:
                self._cache_backend.delete_index()

    # ---------- 缓存 ----------

    def _cache_put(self, session: Session) -> None:
        self._cache[session.session_id] = session
        self._cache.move_to_end(session.session_id)
        while len(self._cache) > self._cache_size:
            self._cache.popitem(last=False)

    # ---------- CRUD ----------

    def create(self, config_name: str = "") -> Session:
        session = Session(session_id=str(uuid.uuid4()), config_name=config_name)
        with self._lock:
            self._cache_put(session)
            if self._index is not None:
                self._index[session.session_id] = session.summary()
                self._sorted = None
            self._persist(session)
        return session

    def get(self, session_id: str) -> Session:
        with self._lock:
            cached = self._cache.get(session_id)
            if cached is not None:
                self._cache.move_to_end(session_id)
                return cached

            session: Session | None = None
            if self._cache_backend is not None:
                raw = self._cache_backend.get_session(session_id)
                if isinstance(raw, dict):
                    try:
                        session = Session.from_dict(raw)
                    except (KeyError, TypeError):
                        session = None
            if session is None:
                session = self._store.load(session_id)
                if session is None:
                    raise NotFound(f"会话不存在: {session_id}")
                if self._cache_backend is not None:
                    self._cache_backend.set_session(session_id, session.to_dict())
            self._cache_put(session)
            return session

    def get_or_none(self, session_id: str | None) -> Session | None:
        if not session_id:
            return None
        try:
            return self.get(session_id)
        except NotFound:
            return None

    def list(self) -> list[dict[str, Any]]:
        """列出全部会话，零文件 IO（走内存索引 + 排序缓存）。"""
        with self._lock:
            if self._sorted is None:
                items = list(self.index.values())
                items.sort(key=lambda x: x.get("updated_at", ""), reverse=True)
                self._sorted = items
            return list(self._sorted)

    def save(self, session: Session) -> None:
        with self._lock:
            self._cache_put(session)
            if self._index is not None:
                self._index[session.session_id] = session.summary()
                self._sorted = None
            self._persist(session)

    def delete(self, session_id: str) -> None:
        with self._lock:
            if not self._store.delete(session_id):
                raise NotFound(f"会话不存在: {session_id}")
            self._cache.pop(session_id, None)
            if self._cache_backend is not None:
                self._cache_backend.delete_session(session_id)
            if self._index is not None:
                self._index.pop(session_id, None)
                self._sorted = None
            self._sync_index_cache()

    def rename(self, session_id: str, name: str) -> Session:
        session = self.get(session_id)
        session.name = name
        self.save(session)
        return session

    def rollback(self, session_id: str) -> Session:
        """回滚最后一轮问答。"""
        session = self.get(session_id)
        msgs = session.messages
        if msgs and msgs[-1].role == "assistant" and len(msgs) >= 2:
            del msgs[-2:]
        elif msgs:
            del msgs[-1:]
        for i, m in enumerate(msgs):
            m.index = i
            m.id = f"{session_id}_{i:04d}"
        self.save(session)
        return session

    def delete_message(self, session_id: str, qa_id: str) -> Session:
        session = self.get(session_id)
        session.messages = [m for m in session.messages if m.qa_id != qa_id]
        for i, m in enumerate(session.messages):
            m.index = i
            m.id = f"{session_id}_{i:04d}"
        self.save(session)
        return session

    # ---------- 持久化 ----------

    def _persist(self, session: Session) -> None:
        self._store.write(session)
        if self._cache_backend is not None:
            self._cache_backend.set_session(session.session_id, session.to_dict())
        self._sync_index_cache()

    def _sync_index_cache(self) -> None:
        if self._cache_backend is None:
            return
        if self._index is not None:
            self._cache_backend.set_index(self._index)
        else:
            self._cache_backend.delete_index()
