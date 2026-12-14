"""MySQL 会话存储（Docker 多容器栈中的 mysql 容器）。

整行存储会话 JSON（data 列）+ 若干摘要列，便于列表查询。
接口与 FileSessionStore 一致：load_index / load / write / delete。
"""

from __future__ import annotations

import json
import logging
import threading
import time
from typing import Any

from core.sessions import Session

logger = logging.getLogger(__name__)

SCHEMA = """
CREATE TABLE IF NOT EXISTS sessions (
    session_id VARCHAR(64) PRIMARY KEY,
    created_at VARCHAR(40) NOT NULL,
    updated_at VARCHAR(40) NOT NULL,
    config_name VARCHAR(128) NOT NULL DEFAULT '',
    name VARCHAR(255) NOT NULL DEFAULT '',
    message_count INT NOT NULL DEFAULT 0,
    data LONGTEXT NOT NULL,
    INDEX idx_updated_at (updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
"""

UPSERT = """
INSERT INTO sessions (session_id, created_at, updated_at, config_name, name, message_count, data)
VALUES (%s, %s, %s, %s, %s, %s, %s)
ON DUPLICATE KEY UPDATE
    updated_at=VALUES(updated_at),
    config_name=VALUES(config_name),
    name=VALUES(name),
    message_count=VALUES(message_count),
    data=VALUES(data)
"""


class MySQLSessionStore:
    def __init__(
        self,
        host: str,
        port: int = 3306,
        user: str = "root",
        password: str = "",
        database: str = "emotimate",
        connect_retries: int = 30,
        retry_delay: float = 2.0,
    ):
        try:
            import pymysql
        except ImportError as exc:  # pragma: no cover - 依赖缺失给出明确提示
            raise RuntimeError("pymysql 未安装，无法使用 MySQL 会话存储") from exc

        self._pymysql = pymysql
        self._dsn: dict[str, Any] = {
            "host": host,
            "port": int(port),
            "user": user,
            "password": password,
            "database": database,
            "charset": "utf8mb4",
            "autocommit": True,
            "cursorclass": pymysql.cursors.DictCursor,
            "connect_timeout": 5,
            "read_timeout": 30,
            "write_timeout": 30,
        }
        self._lock = threading.RLock()
        self._conn: Any = None
        self._connect_with_retry(connect_retries, retry_delay)
        self._ensure_schema()
        logger.info("MySQL 会话存储已就绪: %s:%s/%s", host, port, database)

    # ---------- 连接 ----------

    def _connect_with_retry(self, retries: int, delay: float) -> None:
        last: Exception | None = None
        for attempt in range(1, max(retries, 1) + 1):
            try:
                self._conn = self._pymysql.connect(**self._dsn)
                return
            except Exception as exc:
                last = exc
                logger.info("等待 MySQL 就绪 (%d/%d): %s", attempt, retries, exc)
                time.sleep(delay)
        raise RuntimeError(f"无法连接 MySQL: {last}")

    def _connect(self) -> Any:
        if self._conn is not None:
            try:
                self._conn.ping(reconnect=True)
                return self._conn
            except Exception:
                self._conn = None
        self._conn = self._pymysql.connect(**self._dsn)
        return self._conn

    def _ensure_schema(self) -> None:
        with self._lock, self._connect().cursor() as cur:
            cur.execute(SCHEMA)

    # ---------- 存储接口 ----------

    def load_index(self) -> dict[str, dict[str, Any]]:
        with self._lock, self._connect().cursor() as cur:
            cur.execute(
                "SELECT session_id, created_at, updated_at, config_name, name, message_count "
                "FROM sessions"
            )
            rows = cur.fetchall()
        return {
            row["session_id"]: {
                "session_id": row["session_id"],
                "created_at": row["created_at"],
                "updated_at": row["updated_at"],
                "config_name": row["config_name"],
                "name": row["name"],
                "message_count": int(row["message_count"]),
            }
            for row in rows
        }

    def load(self, session_id: str) -> Session | None:
        with self._lock, self._connect().cursor() as cur:
            cur.execute("SELECT data FROM sessions WHERE session_id=%s", (session_id,))
            row = cur.fetchone()
        if not row:
            return None
        try:
            raw = row["data"]
            data = json.loads(raw) if isinstance(raw, (str, bytes, bytearray)) else raw
            return Session.from_dict(data)
        except (ValueError, KeyError, TypeError) as exc:
            logger.warning("会话数据损坏 %s: %s", session_id, exc)
            return None

    def write(self, session: Session) -> None:
        summary = session.summary()
        payload = json.dumps(session.to_dict(), ensure_ascii=False)
        with self._lock, self._connect().cursor() as cur:
            cur.execute(
                UPSERT,
                (
                    session.session_id,
                    summary["created_at"],
                    summary["updated_at"],
                    summary["config_name"],
                    summary["name"],
                    summary["message_count"],
                    payload,
                ),
            )

    def delete(self, session_id: str) -> bool:
        with self._lock, self._connect().cursor() as cur:
            cur.execute("DELETE FROM sessions WHERE session_id=%s", (session_id,))
            return cur.rowcount > 0
