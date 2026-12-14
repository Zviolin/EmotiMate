"""Redis 会话缓存（Docker 多容器栈中的 redis 容器）。

写穿缓存：保存/删除会话时同步写 Redis；本地 LRU 未命中时先查 Redis，再回源持久化存储。
Redis 不可用时所有操作静默降级（首次失败打印一条 warning），不影响 API 正常行为。
"""

from __future__ import annotations

import json
import logging
from collections.abc import Callable
from typing import Any

logger = logging.getLogger(__name__)

PREFIX = "emotimate:"


class SessionCache:
    def __init__(self, url: str, ttl: int = 3600):
        import redis

        self._client = redis.Redis.from_url(
            url,
            decode_responses=True,
            socket_timeout=1.5,
            socket_connect_timeout=1.5,
        )
        self._ttl = ttl
        self._warned = False
        if self.ping():
            logger.info("Redis 会话缓存已连接: %s", _mask_url(url))
        else:
            logger.warning("Redis 不可用，会话缓存降级（不影响功能）")

    def ping(self) -> bool:
        try:
            return bool(self._client.ping())
        except Exception as exc:
            self._warn_once(exc)
            return False

    def _warn_once(self, exc: Exception) -> None:
        if not self._warned:
            logger.warning("Redis 操作失败，缓存降级: %s", exc)
            self._warned = True

    def _call(self, fn: Callable[[], Any], default: Any = None) -> Any:
        try:
            return fn()
        except Exception as exc:
            self._warn_once(exc)
            return default

    # ---------- 会话对象 ----------

    def get_session(self, session_id: str) -> dict | None:
        raw = self._call(lambda: self._client.get(f"{PREFIX}session:{session_id}"))
        if not raw:
            return None
        try:
            data = json.loads(raw)
        except json.JSONDecodeError:
            return None
        return data if isinstance(data, dict) else None

    def set_session(self, session_id: str, data: dict) -> None:
        payload = json.dumps(data, ensure_ascii=False)
        self._call(lambda: self._client.set(f"{PREFIX}session:{session_id}", payload, ex=self._ttl))

    def delete_session(self, session_id: str) -> None:
        self._call(lambda: self._client.delete(f"{PREFIX}session:{session_id}"))

    # ---------- 会话索引 ----------

    def get_index(self) -> dict | None:
        raw = self._call(lambda: self._client.get(f"{PREFIX}index"))
        if not raw:
            return None
        try:
            data = json.loads(raw)
        except json.JSONDecodeError:
            return None
        return data if isinstance(data, dict) else None

    def set_index(self, index: dict) -> None:
        payload = json.dumps(index, ensure_ascii=False)
        self._call(lambda: self._client.set(f"{PREFIX}index", payload, ex=self._ttl))

    def delete_index(self) -> None:
        self._call(lambda: self._client.delete(f"{PREFIX}index"))


def _mask_url(url: str) -> str:
    """隐藏 Redis URL 中的密码部分。"""
    if "@" in url and "://" in url:
        scheme, rest = url.split("://", 1)
        return f"{scheme}://***@{rest.split('@', 1)[1]}"
    return url
