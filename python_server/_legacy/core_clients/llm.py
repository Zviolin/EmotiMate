import json
import requests
from typing import List, Optional, Iterator, Any
from dataclasses import dataclass

from core.config.llm import get_active_llm_config, LLMConfig
from core.utils.logger import logger


@dataclass
class LLMMessage:
    """LLM 消息"""
    role: str
    content: str


@dataclass
class LLMResponse:
    """LLM 响应"""
    content: str
    model: str = ""
    usage: dict = None
    error: Optional[str] = None


class LLMClient:
    """LLM 客户端"""

    def __init__(self, config: Optional[LLMConfig] = None):
        """
        初始化 LLM 客户端

        Args:
            config: LLM 配置，如果为 None 则使用活动配置
        """
        self.config = config or get_active_llm_config()
        self.session = requests.Session()

    def chat(
        self,
        messages: List[LLMMessage],
        system: Optional[str] = None,
        temperature: Optional[float] = None,
        max_tokens: Optional[int] = None,
        stream: bool = False
    ) -> LLMResponse:
        """
        发送聊天请求

        Args:
            messages: 消息列表
            system: 系统提示词
            temperature: 温度参数
            max_tokens: 最大 token 数
            stream: 是否使用流式响应

        Returns:
            LLMResponse: LLM 响应
        """
        payload = {
            "model": self.config.model,
            "messages": [
                {"role": msg.role, "content": msg.content}
                for msg in messages
            ],
            "temperature": temperature or self.config.temperature,
            "max_tokens": max_tokens or self.config.max_tokens,
            "stream": stream
        }

        if system:
            payload["messages"].insert(0, {
                "role": "system",
                "content": system
            })

        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {self.config.api_key}"
        }

        endpoint = f"{self.config.base_url}/chat/completions"

        try:
            response = self.session.post(
                endpoint,
                headers=headers,
                json=payload,
                timeout=self.config.timeout,
                stream=stream
            )
            response.raise_for_status()

            if stream:
                return self._handle_stream_response(response)
            else:
                return self._handle_normal_response(response)

        except requests.exceptions.RequestException as e:
            logger.error(f"LLM API 请求失败: {e}")
            raise LLMError(f"API 请求失败: {e}")

    def _handle_normal_response(self, response: requests.Response) -> LLMResponse:
        """处理普通响应"""
        data = response.json()

        if "choices" not in data or len(data["choices"]) == 0:
            raise LLMError("API 响应格式错误")

        choice = data["choices"][0]
        message = choice.get("message", {})

        return LLMResponse(
            content=self.filter_think_content(message.get("content", "")),
            model=data.get("model", self.config.model),
            usage=data.get("usage", {})
        )

    @staticmethod
    def filter_think_content(content: str) -> str:
        """
        过滤思考内容，只保留非思考部分
        - <....> 标签内的思考内容
        - answer: 等显式标记后的最终答案
        """
        import re
        result = re.sub(r'<think>[\s\S]*?</think>', '', content, flags=re.IGNORECASE)
        result = re.sub(r'answer[:：].*', '', result, flags=re.IGNORECASE)
        result = re.sub(r'result[:：].*', '', result, flags=re.IGNORECASE)
        result = result.strip()
        return result if result else content

    def _handle_stream_response(self, response: requests.Response) -> Iterator[str]:
        """处理流式响应"""
        for line in response.iter_lines():
            if line:
                line_text = line.decode('utf-8')
                if line_text.startswith('data: '):
                    data_str = line_text[6:]

                    if data_str == '[DONE]':
                        break

                    try:
                        data = json.loads(data_str)
                        if "choices" in data and len(data["choices"]) > 0:
                            delta = data["choices"][0].get("delta", {})
                            if "content" in delta:
                                content = delta["content"]
                                filtered = self.filter_think_content(content)
                                if filtered:
                                    yield filtered
                    except json.JSONDecodeError:
                        continue

    def chat_simple(
        self,
        message: str,
        system: Optional[str] = None,
        **kwargs
    ) -> str:
        """
        简单聊天接口

        Args:
            message: 用户消息
            system: 系统提示词
            **kwargs: 其他参数

        Returns:
            str: AI 回复内容
        """
        messages = [LLMMessage(role="user", content=message)]
        response = self.chat(messages, system=system, **kwargs)
        return response.content

    def chat_stream(
        self,
        message: str,
        system: Optional[str] = None,
        **kwargs
    ) -> Iterator[str]:
        """
        流式聊天接口

        Args:
            message: 用户消息
            system: 系统提示词
            **kwargs: 其他参数

        Yields:
            str: AI 回复内容片段
        """
        messages = [LLMMessage(role="user", content=message)]
        return self.chat(messages, system=system, stream=True, **kwargs)

    def chat_with_history(
        self,
        messages: List[LLMMessage],
        system: Optional[str] = None,
        temperature: Optional[float] = None,
        max_tokens: Optional[int] = None
    ) -> str:
        """
        带历史记录的聊天

        Args:
            messages: 消息列表（包含历史记录）
            system: 系统提示词
            temperature: 温度参数
            max_tokens: 最大 token 数

        Returns:
            str: AI 回复内容
        """
        response = self.chat(
            messages=messages,
            system=system,
            temperature=temperature,
            max_tokens=max_tokens,
            stream=False
        )
        return response.content


class LLMError(Exception):
    """LLM 错误"""
    pass


def chat(message: str, system: Optional[str] = None, **kwargs) -> str:
    """
    使用默认配置进行简单对话

    Args:
        message: 用户消息
        system: 系统提示词
        **kwargs: 其他参数

    Returns:
        str: AI 回复内容
    """
    client = LLMClient()
    return client.chat_simple(message, system=system, **kwargs)


def chat_stream(message: str, system: Optional[str] = None, **kwargs) -> Iterator[str]:
    """
    使用默认配置进行流式对话

    Args:
        message: 用户消息
        system: 系统提示词
        **kwargs: 其他参数

    Yields:
        str: AI 回复内容片段
    """
    client = LLMClient()
    return client.chat_stream(message, system=system, **kwargs)
