"""应用配置：从环境变量加载，带默认值。"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


@dataclass(frozen=True)
class Settings:
    host: str = field(default_factory=lambda: os.getenv("SERVER_HOST", "127.0.0.1"))
    port: int = field(default_factory=lambda: int(os.getenv("SERVER_PORT", "8081")))

    qianfan_api_key: str = field(default_factory=lambda: os.getenv("QIANFAN_API_KEY", ""))
    qianfan_model: str = field(
        default_factory=lambda: os.getenv("QIANFAN_MODEL", "deepseek-v4.1-flash-1017")
    )

    base_dir: Path = BASE_DIR
    config_dir: Path = BASE_DIR / "config"
    sessions_dir: Path = BASE_DIR / "config" / "sessions"
    output_dir: Path = BASE_DIR / "output"
    assets_dir: Path = BASE_DIR / "assets"
    models_dir: Path = BASE_DIR / "models"

    # 会话缓存上限（超过后按 LRU 淘汰）
    session_cache_size: int = 128
    # 单次请求保留的历史轮数上限
    max_history_turns: int = 20

    # ---- 可选基础设施（Docker 多容器栈注入；留空则退回本地文件存储）----
    # 会话存储后端："" / "file" / "mysql"（默认：配置了 MYSQL_HOST 即用 mysql）
    session_backend: str = field(default_factory=lambda: os.getenv("SESSION_BACKEND", ""))
    mysql_host: str = field(default_factory=lambda: os.getenv("MYSQL_HOST", ""))
    mysql_port: int = field(default_factory=lambda: int(os.getenv("MYSQL_PORT", "3306")))
    mysql_user: str = field(default_factory=lambda: os.getenv("MYSQL_USER", "root"))
    mysql_password: str = field(default_factory=lambda: os.getenv("MYSQL_PASSWORD", ""))
    mysql_database: str = field(default_factory=lambda: os.getenv("MYSQL_DATABASE", "emotimate"))

    # Redis 会话缓存
    redis_url: str = field(default_factory=lambda: os.getenv("REDIS_URL", ""))

    # MinIO 对象存储（输出音频/表情 JSON）
    minio_endpoint: str = field(default_factory=lambda: os.getenv("MINIO_ENDPOINT", ""))
    minio_access_key: str = field(default_factory=lambda: os.getenv("MINIO_ACCESS_KEY", ""))
    minio_secret_key: str = field(default_factory=lambda: os.getenv("MINIO_SECRET_KEY", ""))
    minio_bucket: str = field(default_factory=lambda: os.getenv("MINIO_BUCKET", "emotimate-output"))
    minio_secure: bool = field(
        default_factory=lambda: os.getenv("MINIO_SECURE", "0").lower() in ("1", "true", "yes")
    )

    # FDM 推理微服务地址（留空则在进程内子进程跑 LAM）
    fdm_service_url: str = field(default_factory=lambda: os.getenv("FDM_SERVICE_URL", ""))

    def ensure_dirs(self) -> None:
        for d in (self.config_dir, self.sessions_dir, self.output_dir):
            d.mkdir(parents=True, exist_ok=True)


_settings: Settings | None = None


def get_settings() -> Settings:
    global _settings
    if _settings is None:
        _settings = Settings()
        _settings.ensure_dirs()
    return _settings
