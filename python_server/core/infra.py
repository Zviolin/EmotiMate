"""基础设施装配：按环境变量选择会话存储（文件 / MySQL）、缓存（Redis）与对象存储（MinIO）。"""

from __future__ import annotations

import logging

from core.sessions import FileSessionStore, SessionRepository
from core.settings import Settings

logger = logging.getLogger(__name__)


def build_session_store(settings: Settings):
    """SESSION_BACKEND 显式指定优先；否则配置了 MYSQL_HOST 即用 MySQL，默认本地文件。"""
    backend = settings.session_backend.strip().lower() or (
        "mysql" if settings.mysql_host else "file"
    )
    if backend == "mysql":
        from core.session_mysql import MySQLSessionStore

        return MySQLSessionStore(
            host=settings.mysql_host,
            port=settings.mysql_port,
            user=settings.mysql_user,
            password=settings.mysql_password,
            database=settings.mysql_database,
        )
    if backend != "file":
        logger.warning("未知 SESSION_BACKEND=%s，退回本地文件存储", backend)
    return FileSessionStore(settings.sessions_dir)


def build_session_cache(settings: Settings):
    if not settings.redis_url:
        return None
    from core.session_cache import SessionCache

    try:
        return SessionCache(settings.redis_url)
    except Exception as exc:
        logger.warning("Redis 初始化失败，使用无缓存模式: %s", exc)
        return None


def build_session_repository(settings: Settings) -> SessionRepository:
    store = build_session_store(settings)
    cache = build_session_cache(settings)
    logger.info(
        "会话存储: %s | 缓存: %s",
        type(store).__name__,
        type(cache).__name__ if cache is not None else "none",
    )
    return SessionRepository(cache_size=settings.session_cache_size, store=store, cache=cache)
