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
