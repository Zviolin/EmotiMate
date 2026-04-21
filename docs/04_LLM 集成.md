# LLM 集成文档

## 1. 概述

EmotiMate 集成了多种大语言模型（LLM），通过统一的配置管理系统实现灵活切换和扩展。

## 2. 支持的模型

### 2.1 已集成的模型

| 模型名称 | 提供商 | API 端点 | 特点 |
|---------|--------|---------|------|
| MiniMax-M2.7 | MiniMax | https://api.minimax.chat/v1 | 高性能对话模型 |
| MiniMax-M2.5 | MiniMax | https://api.minimax.chat/v1 | 经济型对话模型 |

### 2.2 扩展新模型

要添加新的 LLM 提供商，需要：

1. 在 `core/clients/llm.py` 中添加客户端支持
2. 在 `config/llm_config.json` 中添加配置
3. 在 `handlers/llm_handler.py` 中确保兼容性

## 3. 配置管理

### 3.1 配置文件结构

```json
{
  "active_config": "MiniMax-M2.7",
  "configs": {
    "MiniMax-M2.7": {
      "name": "MiniMax-M2.7",
      "api_key": "sk-xxx",
      "base_url": "https://api.minimax.chat/v1",
      "model": "MiniMax-M2.7",
      "temperature": 0.7,
      "max_tokens": 1000,
      "timeout": 30
    },
    "MiniMax-M2.5": {
      "name": "MiniMax-M2.5",
      "api_key": "sk-xxx",
      "base_url": "https://api.minimax.chat/v1",
      "model": "MiniMax-M2.5",
      "temperature": 0.7,
      "max_tokens": 1000,
      "timeout": 30
    }
  }
}
```

### 3.2 配置参数说明

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| name | string | ✓ | 配置名称（唯一标识） |
| api_key | string | ✓ | API 密钥 |
| base_url | string | ✓ | API 基础 URL |
| model | string | ✓ | 模型名称 |
| temperature | float | ✗ | 温度（0.0-2.0），默认 0.7 |
| max_tokens | int | ✗ | 最大 token 数，默认 1000 |
| timeout | int | ✗ | 请求超时时间（秒），默认 30 |

### 3.3 配置管理操作

#### 3.3.1 获取所有配置

```python
from core.config.llm import get_llm_config_manager

config_manager = get_llm_config_manager()
all_configs = config_manager.get_all_configs()
active_config = config_manager.get_active_config()
```

#### 3.3.2 切换配置

```python
# 切换到指定配置
success = config_manager.set_active_config("MiniMax-M2.5")

if success:
    print("配置切换成功")
else:
    print("配置不存在")
```

#### 3.3.3 添加新配置

```python
from core.config.llm import LLMConfig

new_config = LLMConfig(
    name="GPT-4",
    api_key="sk-xxx",
    base_url="https://api.openai.com/v1",
    model="gpt-4",
    temperature=0.7,
    max_tokens=2000,
    timeout=60
)

config_manager.add_config(new_config)
config_manager.set_active_config("GPT-4")
```

#### 3.3.4 删除配置

```python
config_manager.remove_config("MiniMax-M2.5")
```

## 4. LLM 客户端

### 4.1 客户端实现

```python
# core/clients/llm.py
from typing import List, Dict, Generator
import requests
import json

class LLMMessage:
    def __init__(self, role: str, content: str):
        self.role = role
        self.content = content
    
    def to_dict(self) -> Dict:
        return {"role": self.role, "content": self.content}

class LLMError(Exception):
    pass

class LLMClient:
    def __init__(self, config: LLMConfig):
        self.config = config
        self.session = requests.Session()
        self.session.headers.update({
            'Authorization': f'Bearer {config.api_key}',
            'Content-Type': 'application/json'
        })
    
    def chat(self, messages: List[LLMMessage]) -> str:
        """普通对话"""
        url = f"{self.config.base_url}/chat/completions"
        
        payload = {
            "model": self.config.model,
            "messages": [msg.to_dict() for msg in messages],
            "temperature": self.config.temperature,
            "max_tokens": self.config.max_tokens
        }
        
        try:
            response = self.session.post(
                url,
                json=payload,
                timeout=self.config.timeout
            )
            response.raise_for_status()
            
            result = response.json()
            return result['choices'][0]['message']['content']
            
        except requests.exceptions.Timeout:
            raise LLMError("请求超时")
        except requests.exceptions.RequestException as e:
            raise LLMError(f"请求失败：{str(e)}")
    
    def chat_stream(self, messages: List[LLMMessage]) -> Generator[str, None, None]:
        """流式对话"""
        url = f"{self.config.base_url}/chat/completions"
        
        payload = {
            "model": self.config.model,
            "messages": [msg.to_dict() for msg in messages],
            "temperature": self.config.temperature,
            "max_tokens": self.config.max_tokens,
            "stream": True
        }
        
        try:
            response = self.session.post(
                url,
                json=payload,
                timeout=self.config.timeout,
                stream=True
            )
            response.raise_for_status()
            
            for line in response.iter_lines():
                if line:
                    line = line.decode('utf-8')
                    if line.startswith('data: '):
                        data = line[6:]
                        if data == '[DONE]':
                            break
                        
                        try:
                            chunk = json.loads(data)
                            if chunk['choices'] and chunk['choices'][0]['delta'].get('content'):
                                yield chunk['choices'][0]['delta']['content']
                        except json.JSONDecodeError:
                            continue
                            
        except requests.exceptions.Timeout:
            raise LLMError("流式请求超时")
        except requests.exceptions.RequestException as e:
            raise LLMError(f"流式请求失败：{str(e)}")
    
    def test_connection(self) -> bool:
        """测试连接"""
        try:
            messages = [LLMMessage("user", "你好")]
            response = self.chat(messages)
            return bool(response)
        except LLMError:
            return False
```

### 4.2 使用示例

```python
from core.clients.llm import LLMClient, LLMMessage
from core.config.llm import get_active_llm_config

# 获取当前活动配置
config = get_active_llm_config()

# 创建客户端
client = LLMClient(config)

# 普通对话
messages = [
    LLMMessage("system", "你是一个有帮助的助手。"),
    LLMMessage("user", "你好，请介绍一下自己。")
]

response = client.chat(messages)
print(response)

# 流式对话
messages = [
    LLMMessage("user", "请写一首关于春天的诗。")
]

for chunk in client.chat_stream(messages):
    print(chunk, end='', flush=True)
```

## 5. LLM Handler

### 5.1 流式对话处理

```python
# handlers/llm_handler.py
class LLMHandler:
    def handle_stream_chat(self, handler: BaseHTTPRequestHandler) -> int:
        """处理流式对话请求"""
        data = self._parse_json_body(handler)
        
        message = data.get('message')
        session_id = data.get('session_id')
        config_name = data.get('config_name')
        use_rag = data.get('use_rag', False)
        
        # 1. 获取配置
        if config_name:
            config = self.config_manager.get_config(config_name)
        else:
            config = self.config_manager.get_active_config()
        
        # 2. 获取对话历史
        history = []
        if session_id:
            session_data = session_manager.load_session(session_id)
            if session_data:
                history = session_data.get('messages', [])[-10:]
        
        # 3. RAG 检索（可选）
        context = ""
        if use_rag and rag_handler:
            knowledge_chunks = rag_handler.retrieve(message)
            if knowledge_chunks:
                context = "\n\n".join([chunk['text'] for chunk in knowledge_chunks])
        
        # 4. 构建消息
        system_prompt = "你是一个有帮助的助手。"
        if context:
            system_prompt += f"\n\n请基于以下知识背景回答问题：\n{context}"
        
        messages = [
            LLMMessage("system", system_prompt),
            *history,
            LLMMessage("user", message)
        ]
        
        # 5. 创建客户端并流式响应
        client = LLMClient(config)
        
        handler.send_response(200)
        handler.send_header('Content-Type', 'text/event-stream')
        handler.send_cors_headers()
        handler.end_headers()
        
        full_response = ""
        for chunk in client.chat_stream(messages):
            # 发送 SSE 数据
            data = json.dumps({'content': chunk}, ensure_ascii=False)
            handler.wfile.write(f"data: {data}\n\n".encode())
            full_response += chunk
        
        # 发送结束标记
        handler.wfile.write(b"data: [DONE]\n\n")
        
        # 6. 保存会话
        if session_id:
            session_manager.add_message(session_id, "user", message)
            session_manager.add_message(session_id, "assistant", full_response)
        
        return 0
```

### 5.2 文本后处理

```python
class LLMHandler:
    @staticmethod
    def _filter_think_content(text: str) -> str:
        """过滤 think 标签内容"""
        import re
        # 移除 <think> 标签及其内容
        result = re.sub(r'<think>[\s\S]*?</think>', '', text, flags=re.IGNORECASE)
        result = re.sub(r'<think>[\s\S]*?</think>', '', result, flags=re.IGNORECASE)
        result = re.sub(r'answer[:：].*', '', result, flags=re.IGNORECASE)
        result = re.sub(r'result[:：].*', '', result, flags=re.IGNORECASE)
        return result.strip()
    
    @staticmethod
    def _clean_text_format(text: str) -> str:
        """清理文本格式"""
        import re
        # 移除 Markdown 符号
        result = re.sub(r'[#*_`~\[\]{}]', '', text)
        # 移除表格符号
        result = re.sub(r'\|.*?\|', '', result)
        # 合并重复标点
        result = re.sub(r'[！!?？.。]{2,}', '。', result)
        # 移除 URL
        result = re.sub(r'https?://\S+', '', result)
        # 合并空白字符
        result = re.sub(r'\s+', ' ', result)
        return result.strip()
    
    @staticmethod
    def _filter_text_for_tts(text: str) -> str:
        """为 TTS 过滤文本"""
        import re
        import emoji
        
        # 移除 Emoji
        text = emoji.replace_emoji(text, '')
        
        # 移除标点符号
        punctuation = '，。、；：""''【】《》——…·～「」『』?!.,;:()（）[]{}【】《》〈〉〖〗〘〙〚〛‹›«»'
        text = text.translate(str.maketrans('', '', punctuation))
        
        # 移除非文字字符
        text = re.sub(r'[^\w\u4e00-\u9fff\u3400-\u4dbf\uac00-\ud7af\u3040-\u309f\u30a0-\u30ff]+', '', text)
        
        return text.strip()
```

## 6. 最佳实践

### 6.1 错误处理

```python
try:
    config = get_active_llm_config()
    client = LLMClient(config)
    
    messages = [LLMMessage("user", "你好")]
    response = client.chat(messages)
    
except LLMError as e:
    logger.error(f"LLM 错误：{e}")
    # 返回友好的错误消息
    response = "抱歉，我现在无法回答您的问题，请稍后再试。"
    
except Exception as e:
    logger.error(f"未知错误：{e}")
    response = "发生了未知错误，请稍后再试。"
```

### 6.2 性能优化

```python
# 1. 客户端复用（单例模式）
class LLMClientPool:
    _instances = {}
    
    @classmethod
    def get_client(cls, config_name: str) -> LLMClient:
        if config_name not in cls._instances:
            config = cls.config_manager.get_config(config_name)
            cls._instances[config_name] = LLMClient(config)
        return cls._instances[config_name]

# 2. 连接池
class LLMClient:
    def __init__(self, config: LLMConfig):
        self.config = config
        self.session = requests.Session()  # 复用连接
        # ...
```

### 6.3 安全建议

```python
# 1. API Key 保护
# 不要将 API Key 写入代码
# 使用环境变量
import os
api_key = os.getenv('MINIMAX_API_KEY')

# 2. 输入验证
def validate_message(message: str) -> bool:
    if not message or len(message.strip()) == 0:
        return False
    if len(message) > 10000:  # 限制最大长度
        return False
    return True

# 3. 速率限制
class RateLimiter:
    def __init__(self, max_requests: int, window_seconds: int):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self.requests = []
    
    def allow_request(self) -> bool:
        now = time.time()
        self.requests = [t for t in self.requests if now - t < self.window_seconds]
        
        if len(self.requests) < self.max_requests:
            self.requests.append(now)
            return True
        return False
```

## 7. 调试技巧

### 7.1 日志记录

```python
import logging

logger = logging.getLogger('llm')

class LLMClient:
    def chat(self, messages: List[LLMMessage]) -> str:
        logger.info(f"发送对话请求，消息数：{len(messages)}")
        logger.debug(f"消息内容：{messages}")
        
        try:
            response = self._send_request(messages)
            logger.info(f"收到响应，长度：{len(response)}")
            return response
        except Exception as e:
            logger.error(f"请求失败：{e}")
            raise
```

### 7.2 性能分析

```python
import time

class LLMClient:
    def chat(self, messages: List[LLMMessage]) -> str:
        start_time = time.time()
        
        response = self._send_request(messages)
        
        duration = time.time() - start_time
        logger.info(f"请求耗时：{duration:.2f}秒")
        
        return response
```

## 8. 故障排查

### 8.1 常见问题

#### 问题 1: API Key 无效
```
错误：401 Unauthorized
原因：API Key 错误或过期
解决：检查配置文件中的 api_key 是否正确
```

#### 问题 2: 请求超时
```
错误：TimeoutError
原因：网络问题或服务器响应慢
解决：增加 timeout 值，或检查网络连接
```

#### 问题 3: 流式响应中断
```
错误：连接意外关闭
原因：网络不稳定或服务器问题
解决：实现重连机制，检查服务器状态
```

### 8.2 诊断命令

```python
# 测试 LLM 连接
from core.clients.llm import LLMClient
from core.config.llm import get_active_llm_config

config = get_active_llm_config()
client = LLMClient(config)

# 测试连接
if client.test_connection():
    print("连接正常")
else:
    print("连接失败")

# 简单对话测试
from core.clients.llm import LLMMessage
response = client.chat([LLMMessage("user", "你好")])
print(f"测试响应：{response}")
```

## 9. 扩展指南

### 9.1 添加新的 LLM 提供商

以添加 OpenAI GPT 为例：

```python
# 1. 在 core/clients/llm.py 中添加 GPT 支持
class GPTClient(LLMClient):
    def __init__(self, config: LLMConfig):
        super().__init__(config)
        # GPT 特定的初始化
    
    def chat_stream(self, messages: List[LLMMessage]) -> Generator[str, None, None]:
        # GPT 特定的流式处理
        # ...

# 2. 在 config/llm_config.json 中添加配置
{
  "configs": {
    "GPT-4": {
      "name": "GPT-4",
      "api_key": "sk-xxx",
      "base_url": "https://api.openai.com/v1",
      "model": "gpt-4"
    }
  }
}

# 3. 在 LLMHandler 中根据配置选择客户端
def get_client_for_config(self, config: LLMConfig) -> LLMClient:
    if 'openai.com' in config.base_url:
        return GPTClient(config)
    elif 'minimax.chat' in config.base_url:
        return MiniMaxClient(config)
    else:
        return LLMClient(config)
```

---

以上是 EmotiMate 的 LLM 集成完整文档。
