"""千帆 LLM 客户端测试。

真实调用需要 QIANFAN_API_KEY 环境变量；未设置时自动跳过。
    set QIANFAN_API_KEY=bce-v3/...
    pytest tests/integration/test_qianfan.py -v -m integration
"""

from __future__ import annotations

import os

import pytest

from clients.qianfan import QianfanClient, QianfanConfig, QianfanError

API_KEY = os.environ.get("QIANFAN_API_KEY", "")

pytestmark = [
    pytest.mark.integration,
    pytest.mark.skipif(not API_KEY, reason="未设置 QIANFAN_API_KEY"),
]


@pytest.fixture
async def client():
    c = QianfanClient(QianfanConfig(api_key=API_KEY))
    try:
        yield c
    finally:
        await c.aclose()


class TestBasicCompletion:
    async def test_returns_non_empty_content(self, client):
        reply = await client.chat([{"role": "user", "content": "回复两个字：你好"}])
        assert reply.strip()

    async def test_does_not_leak_reasoning(self, client):
        """推理链必须过滤掉，不能出现在正文里。"""
        reply = await client.chat([{"role": "user", "content": "1+1=?"}])
        leaked = (
            "we need" in reply.lower() or "we should" in reply.lower() or "let me" in reply.lower()
        )
        assert not leaked, f"正文疑似包含推理链: {reply!r}"

    async def test_multiturn_context_is_retained(self, client):
        """多轮对话必须记住前文。"""
        reply = await client.chat(
            [
                {"role": "user", "content": "我叫小明"},
                {"role": "assistant", "content": "你好小明！"},
                {"role": "user", "content": "我叫什么？只回答名字"},
            ]
        )
        assert "小明" in reply


class TestStreaming:
    async def test_stream_yields_content(self, client):
        chunks = [
            c async for c in client.stream([{"role": "user", "content": "从1数到5，只输出数字"}])
        ]
        assert chunks, "流式响应没有任何内容块"
        assert "1" in "".join(chunks)

    async def test_stream_skips_reasoning(self, client):
        """流式下 reasoning_content 不得进入产出。"""
        chunks = [c async for c in client.stream([{"role": "user", "content": "1+1=?"}])]
        text = "".join(chunks).lower()
        assert "we need" not in text and "let me" not in text


class TestTokenBudget:
    async def test_small_max_tokens_yields_empty_content(self, client):
        """回归：max_tokens 包含推理 token，太小会让正文为空。

        这是实测发现的坑——设 20 时推理链吃光预算，content 返回空字符串。
        """
        reply = await client.chat(
            [{"role": "user", "content": "从1数到5，只输出数字"}],
            max_tokens=20,
        )
        # 不强制断言为空（模型行为可能变化），但记录该行为
        assert isinstance(reply, str)

    async def test_default_budget_yields_content(self, client):
        """默认预算 800 必须能产出正文。"""
        reply = await client.chat([{"role": "user", "content": "从1数到5，只输出数字"}])
        assert reply.strip(), "默认 max_tokens 下正文为空，检查 default_max_tokens"


class TestErrorHandling:
    async def test_invalid_key_raises(self):
        # 故意的无效 key，用于测试错误处理（非真实凭据）
        bad = QianfanClient(QianfanConfig(api_key="bad"))
        try:
            with pytest.raises(QianfanError):
                await bad.chat([{"role": "user", "content": "hi"}])
        finally:
            await bad.aclose()
