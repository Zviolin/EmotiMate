"""千帆客户端的离线单元测试（不调真实 API）。"""

from __future__ import annotations

import json

import pytest

from clients.qianfan import QianfanClient, QianfanConfig, QianfanError


class TestConfig:
    def test_endpoint_has_tokenplan_prefix(self):
        cfg = QianfanConfig(api_key="k")
        assert cfg.endpoint == "https://qianfan.baidubce.com/v2/tokenplan/personal/chat/completions"

    def test_default_max_tokens_is_large_enough(self):
        """回归：max_tokens 含推理 token，太小会让正文为空。"""
        cfg = QianfanConfig(api_key="k")
        assert cfg.default_max_tokens >= 500

    def test_base_url_trailing_slash_stripped(self):
        cfg = QianfanConfig(api_key="k", base_url="https://x/y/")
        assert cfg.endpoint == "https://x/y/chat/completions"


class TestPayload:
    def _client(self):
        return QianfanClient(QianfanConfig(api_key="k"), client=object())  # type: ignore[arg-type]

    def test_payload_uses_default_max_tokens(self):
        c = self._client()
        payload = c._payload([{"role": "user", "content": "hi"}], stream=False)
        assert payload["max_tokens"] == 800

    def test_payload_respects_override(self):
        c = self._client()
        payload = c._payload([{"role": "user", "content": "hi"}], stream=False, max_tokens=123)
        assert payload["max_tokens"] == 123

    def test_payload_omits_none_temperature(self):
        c = self._client()
        payload = c._payload([], stream=True)
        assert "temperature" not in payload

    def test_payload_includes_temperature_when_set(self):
        c = self._client()
        payload = c._payload([], stream=True, temperature=0.5)
        assert payload["temperature"] == 0.5

    def test_stream_flag(self):
        c = self._client()
        assert c._payload([], stream=True)["stream"] is True
        assert c._payload([], stream=False)["stream"] is False

    def test_headers_carry_bearer(self):
        c = self._client()
        assert c._headers()["Authorization"] == "Bearer k"
        assert c._headers()["Content-Type"] == "application/json"


class TestStreamParsing:
    """验证流式解析只取 content，跳过 reasoning_content。"""

    async def test_skips_reasoning_and_yields_content(self, monkeypatch):
        chunks = [
            'data: {"choices":[{"delta":{"content":null,"reasoning_content":"思考"}}]}',
            'data: {"choices":[{"delta":{"content":"你好"}}]}',
            'data: {"choices":[{"delta":{"content":"世界"}}]}',
            "data: [DONE]",
        ]

        class FakeResp:
            status_code = 200

            async def aread(self):
                return b""

            async def aiter_lines(self):
                for c in chunks:
                    yield c

            async def __aenter__(self):
                return self

            async def __aexit__(self, *a):
                return False

        class FakeClient:
            def stream(self, *a, **kw):
                return FakeResp()

        c = QianfanClient(QianfanConfig(api_key="k"), client=FakeClient())  # type: ignore[arg-type]
        out = [x async for x in c.stream([{"role": "user", "content": "hi"}])]
        assert out == ["你好", "世界"]

    async def test_raises_on_http_error(self):
        class FakeResp:
            status_code = 401

            async def aread(self):
                return b'{"error":"unauthorized"}'

            async def aiter_lines(self):
                yield ""

            async def __aenter__(self):
                return self

            async def __aexit__(self, *a):
                return False

        class FakeClient:
            def stream(self, *a, **kw):
                return FakeResp()

        c = QianfanClient(QianfanConfig(api_key="k"), client=FakeClient())  # type: ignore[arg-type]
        with pytest.raises(QianfanError, match="HTTP 401"):
            _ = [x async for x in c.stream([{"role": "user", "content": "hi"}])]

    async def test_ignores_malformed_json(self):
        chunks = [
            "data: not-json",
            'data: {"choices":[{"delta":{"content":"ok"}}]}',
            "data: [DONE]",
        ]

        class FakeResp:
            status_code = 200

            async def aread(self):
                return b""

            async def aiter_lines(self):
                for c in chunks:
                    yield c

            async def __aenter__(self):
                return self

            async def __aexit__(self, *a):
                return False

        class FakeClient:
            def stream(self, *a, **kw):
                return FakeResp()

        c = QianfanClient(QianfanConfig(api_key="k"), client=FakeClient())  # type: ignore[arg-type]
        out = [x async for x in c.stream([{"role": "user", "content": "hi"}])]
        assert out == ["ok"]


class TestNonStreamParsing:
    async def test_returns_content(self):
        body = json.dumps({"choices": [{"message": {"content": "答案"}}]}).encode()

        class FakeResp:
            status_code = 200

            async def aread(self):
                return body

            async def __aenter__(self):
                return self

            async def __aexit__(self, *a):
                return False

        class FakeClient:
            def stream(self, *a, **kw):
                return FakeResp()

        c = QianfanClient(QianfanConfig(api_key="k"), client=FakeClient())  # type: ignore[arg-type]
        assert await c.chat([{"role": "user", "content": "hi"}]) == "答案"

    async def test_raises_on_bad_shape(self):
        body = json.dumps({"unexpected": True}).encode()

        class FakeResp:
            status_code = 200

            async def aread(self):
                return body

            async def __aenter__(self):
                return self

            async def __aexit__(self, *a):
                return False

        class FakeClient:
            def stream(self, *a, **kw):
                return FakeResp()

        c = QianfanClient(QianfanConfig(api_key="k"), client=FakeClient())  # type: ignore[arg-type]
        with pytest.raises(QianfanError, match="响应格式异常"):
            await c.chat([{"role": "user", "content": "hi"}])
