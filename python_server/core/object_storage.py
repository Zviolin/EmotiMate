"""对象存储（MinIO）：TTS 音频与 FDM 表情 JSON 的持久化。

本地 output_dir 仍是写缓存；启用 MinIO（MINIO_ENDPOINT）后生成文件同时上传到 bucket，
/output/{path} 在本地缺失时从 MinIO 回源（容器重建 / 多副本场景）。
未配置时全部函数为无操作 / 返回 None，行为与纯本地一致。
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

from core.settings import get_settings

logger = logging.getLogger(__name__)


class MinioStorage:
    def __init__(
        self,
        endpoint: str,
        access_key: str,
        secret_key: str,
        bucket: str = "emotimate-output",
        secure: bool = False,
    ):
        from minio import Minio

        self._client = Minio(endpoint, access_key=access_key, secret_key=secret_key, secure=secure)
        self._bucket = bucket
        self._ensure_bucket()
        logger.info("MinIO 对象存储已连接: %s/%s", endpoint, bucket)

    def _ensure_bucket(self) -> None:
        try:
            if not self._client.bucket_exists(self._bucket):
                self._client.make_bucket(self._bucket)
        except Exception as exc:
            logger.warning("MinIO bucket 初始化失败（稍后重试）: %s", exc)

    def put_file(self, key: str, local_path: Path) -> bool:
        try:
            self._client.fput_object(self._bucket, key, str(local_path))
            return True
        except Exception as exc:
            logger.warning("MinIO 上传失败 %s: %s", key, exc)
            return False

    def get_bytes(self, key: str) -> bytes | None:
        response: Any = None
        try:
            response = self._client.get_object(self._bucket, key)
            return response.read()
        except Exception:
            return None
        finally:
            if response is not None:
                try:
                    response.close()
                    response.release_conn()
                except Exception:
                    pass


_storage: MinioStorage | None = None
_initialized = False


def get_storage() -> MinioStorage | None:
    """返回 MinIO 存储；未配置 MINIO_ENDPOINT 或连接失败时返回 None。"""
    global _storage, _initialized
    if _initialized:
        return _storage
    _initialized = True
    settings = get_settings()
    if not settings.minio_endpoint:
        return None
    try:
        _storage = MinioStorage(
            endpoint=settings.minio_endpoint,
            access_key=settings.minio_access_key,
            secret_key=settings.minio_secret_key,
            bucket=settings.minio_bucket,
            secure=settings.minio_secure,
        )
    except Exception as exc:
        logger.warning("MinIO 初始化失败，对象存储禁用: %s", exc)
        _storage = None
    return _storage


def reset_storage() -> None:
    """测试用：重置单例，下次 get_storage() 重新读取配置。"""
    global _storage, _initialized
    _storage = None
    _initialized = False


def upload_output(rel_path: str, local_path: Path) -> bool:
    """把 output_dir 下的相对路径文件上传到 MinIO（未配置时直接返回 True）。"""
    storage = get_storage()
    if storage is None:
        return True
    if not local_path.is_file():
        return False
    return storage.put_file(rel_path, local_path)
