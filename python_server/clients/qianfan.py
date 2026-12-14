"""百度千帆 Token Plan Personal 客户端。

实测确认：
- 端点必须带 /tokenplan/personal 前缀，普通 /v2/chat/completions 会拒绝该 key
- 流式响应中 delta.content 先为 null，推理链在 delta.reasoning_content
- 必须跳过 reasoning_content，否则思考过程会显示给用户
"""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from dataclasses import dataclass

import httpx


@dataclass(frozen=True)
class QianfanConfig:
    api_key: str
    base_url: str = "https://qianfan.baidubce.com/v2/tokenplan/personal"
    model: str = "deepseek-v4.1-flash-1017"
    timeout: float = 60.0
    # deepseek-v4.1 的 max_tokens 包含推理 token；实测推理链常耗 200-600 token，
    # 设得太小会导致正文为空（finish_reason=stop 但 content=''）
    default_max_tokens: int = 800

    @property
    def endpoint(self) -> str:
        return f"{self.base_url.rstrip('/')}/chat/completions"


class QianfanError(RuntimeError):
    """千帆调用失败。"""


class QianfanClient:
    """千帆对话客户端，连接池复用。"""

    def __init__(self, config: QianfanConfig, client: httpx.AsyncClient | None = None):
        self._config = config
        self._client = client or httpx.AsyncClient(timeout=config.timeout)
        self._owns_client = client is None

    async def aclose(self) -> None:
        if self._owns_client:
            await self._client.aclose()

    def _payload(self, messages: list[dict], stream: bool, **kw) -> dict:
        payload = {
            "model": self._config.model,
            "messages": messages,
            "stream": stream,
            "max_tokens": kw.get("max_tokens") or self._config.default_max_tokens,
        }
        for key in ("temperature", "top_p"):
            if kw.get(key) is not None:
                payload[key] = kw[key]
        return payload

    def _headers(self) -> dict:
        return {
            "Authorization": f"Bearer {self._config.api_key}",
            "Content-Type": "application/json",
        }

    async def chat(self, messages: list[dict], **kw) -> str:
        """非流式补全，返回正文（不含推理链）。"""
        async with self._client.stream(
            "POST",
            self._config.endpoint,
            headers=self._headers(),
            json=self._payload(messages, stream=False, **kw),
        ) as resp:
            if resp.status_code >= 400:
                body = await resp.aread()
                raise QianfanError(f"HTTP {resp.status_code}: {body[:200]!r}")
            data = json.loads(await resp.aread())
        try:
            return data["choices"][0]["message"]["content"] or ""
        except (KeyError, IndexError) as exc:
            raise QianfanError(f"响应格式异常: {data}") from exc

    async def stream(self, messages: list[dict], **kw) -> AsyncIterator[str]:
        """流式补全，逐块产出正文增量。

        只产出 delta.content，跳过 delta.reasoning_content。
        """
        async with self._client.stream(
            "POST",
            self._config.endpoint,
            headers=self._headers(),
            json=self._payload(messages, stream=True, **kw),
        ) as resp:
            if resp.status_code >= 400:
                body = await resp.aread()
                raise QianfanError(f"HTTP {resp.status_code}: {body[:200]!r}")
            async for line in resp.aiter_lines():
                if not line or not line.startswith("data: "):
                    continue
                chunk = line[6:]
                if chunk == "[DONE]":
                    break
                try:
                    data = json.loads(chunk)
                except json.JSONDecodeError:
                    continue
                choices = data.get("choices") or []
                if not choices:
                    continue
                delta = choices[0].get("delta") or {}
                content = delta.get("content")
                if content:
                    yield content
