"""LLM 服务：封装千帆客户端，提供配置管理与对话能力。"""

from __future__ import annotations

import json
import threading
from collections.abc import AsyncIterator
from dataclasses import asdict, dataclass
from pathlib import Path

from clients.qianfan import QianfanClient, QianfanConfig, QianfanError
from core.errors import InvalidInput, NotFound, UpstreamError
from core.settings import get_settings


@dataclass
class LLMConfig:
    name: str
    api_key: str
    base_url: str
    model: str
    temperature: float = 0.7
    max_tokens: int = 800
    timeout: float = 60.0

    def to_public(self) -> dict:
        """对外视图：密钥打码。"""
        data = asdict(self)
        key = self.api_key
        data["api_key"] = f"{key[:7]}****{key[-4:]}" if len(key) > 12 else "****"
        data["configured"] = bool(key)
        return data


class LLMConfigStore:
    """LLM 配置的读写，带内存缓存。"""

    def __init__(self, config_dir: Path | None = None):
        self._path = (config_dir or get_settings().config_dir) / "llm_config.json"
        self._lock = threading.RLock()
        self._cache: dict[str, LLMConfig] | None = None
        self._active: str = ""

    def _load(self) -> tuple[dict[str, LLMConfig], str]:
        if self._cache is not None:
            return self._cache, self._active
        configs: dict[str, LLMConfig] = {}
        active = ""
        if self._path.exists():
            try:
                raw = json.loads(self._path.read_text(encoding="utf-8"))
                for name, item in (raw.get("configs") or {}).items():
                    configs[name] = LLMConfig(
                        name=name,
                        api_key=item.get("api_key", ""),
                        base_url=item.get("base_url", ""),
                        model=item.get("model", ""),
                        temperature=item.get("temperature", 0.7),
                        max_tokens=item.get("max_tokens", 800),
                        timeout=item.get("timeout", 60.0),
                    )
                active = raw.get("active", "")
            except (OSError, json.JSONDecodeError):
                pass

        # 环境变量提供千帆配置（密钥以 .env 为准，覆盖同名配置）
        settings = get_settings()
        if settings.qianfan_api_key:
            env_cfg = LLMConfig(
                name="qianfan",
                api_key=settings.qianfan_api_key,
                base_url="https://qianfan.baidubce.com/v2/tokenplan/personal",
                model=settings.qianfan_model,
            )
            configs["qianfan"] = env_cfg
            # 仅在没有可用选择时才默认用 qianfan；
            # 否则用户在设置面板里选的配置会被环境变量每次覆盖（选择不生效）。
            if not active or active not in configs:
                active = "qianfan"

        self._cache, self._active = configs, active
        return configs, active

    def list(self) -> list[dict]:
        configs, active = self._load()
        return [{**c.to_public(), "active": name == active} for name, c in configs.items()]

    def get(self, name: str | None = None) -> LLMConfig:
        configs, active = self._load()
        target = name or active
        if not target or target not in configs:
            raise NotFound(f"LLM 配置不存在: {target or '(未指定)'}")
        return configs[target]

    def active(self) -> LLMConfig:
        return self.get(None)

    def add(self, cfg: LLMConfig) -> None:
        with self._lock:
            configs, active = self._load()
            configs[cfg.name] = cfg
            self._persist(configs, active)

    def delete(self, name: str) -> None:
        with self._lock:
            configs, active = self._load()
            if name not in configs:
                raise NotFound(f"LLM 配置不存在: {name}")
            del configs[name]
            self._persist(configs, active if active != name else "")

    def set_active(self, name: str) -> None:
        with self._lock:
            configs, _ = self._load()
            if name not in configs:
                raise NotFound(f"LLM 配置不存在: {name}")
            self._persist(configs, name)

    def _persist(self, configs: dict[str, LLMConfig], active: str) -> None:
        self._cache, self._active = configs, active
        payload = {
            "configs": {n: asdict(c) for n, c in configs.items()},
            "active": active,
        }
        self._path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self._path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp.replace(self._path)


class LLMService:
    """对话服务：持有共享 httpx 连接池。"""

    def __init__(self, store: LLMConfigStore | None = None):
        self._store = store or LLMConfigStore()
        self._clients: dict[str, QianfanClient] = {}
        self._lock = threading.RLock()

    def _client_for(self, cfg: LLMConfig) -> QianfanClient:
        key = f"{cfg.name}:{cfg.model}"
        with self._lock:
            client = self._clients.get(key)
            if client is None:
                client = QianfanClient(
                    QianfanConfig(
                        api_key=cfg.api_key,
                        base_url=cfg.base_url,
                        model=cfg.model,
                        timeout=cfg.timeout,
                        default_max_tokens=cfg.max_tokens,
                    )
                )
                self._clients[key] = client
            return client

    async def complete(self, messages: list[dict], config_name: str | None = None) -> str:
        cfg = self._store.get(config_name)
        if not cfg.api_key:
            raise InvalidInput(f"配置 {cfg.name} 缺少 API Key")
        try:
            return await self._client_for(cfg).chat(
                messages, temperature=cfg.temperature, max_tokens=cfg.max_tokens
            )
        except QianfanError as exc:
            raise UpstreamError(str(exc)) from exc

    async def stream(
        self, messages: list[dict], config_name: str | None = None
    ) -> AsyncIterator[str]:
        cfg = self._store.get(config_name)
        if not cfg.api_key:
            raise InvalidInput(f"配置 {cfg.name} 缺少 API Key")
        try:
            async for chunk in self._client_for(cfg).stream(
                messages, temperature=cfg.temperature, max_tokens=cfg.max_tokens
            ):
                yield chunk
        except QianfanError as exc:
            raise UpstreamError(str(exc)) from exc

    async def aclose(self) -> None:
        for client in self._clients.values():
            await client.aclose()
        self._clients.clear()
