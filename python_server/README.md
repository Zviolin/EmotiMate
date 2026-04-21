# EmotiMate Python 后端服务

EmotiMate 后端是一个基于 Python 内置 HTTP 服务器构建的轻量级 API 服务，提供 LLM 对话、TTS 语音合成、ASR 语音识别、FDM 面部表情生成、RAG 知识库等功能。

## 技术栈

- **Python 3.10+**: 编程语言
- **HTTP Server**: 内置 HTTP 服务器（支持多线程）
- **Whisper**: OpenAI 的语音识别模型
- **LAM Audio2Expression**: 音频到面部表情转换模型
- **Azure TTS**: 微软语音合成服务
- **MiniMax API**: 大语言模型 API
- **NumPy**: 数值计算
- **Librosa**: 音频处理
- **SciPy**: 科学计算

## 目录结构

```
python_server/
├── app.py                    # 主服务器入口
├── requirements.txt          # Python 依赖
│
├── core/                     # 核心模块
│   ├── clients/             # API 客户端
│   │   ├── __init__.py
│   │   ├── llm.py           # LLM 客户端
│   │   ├── tts.py           # TTS 客户端
│   │   └── vision.py        # 视觉客户端
│   │
│   ├── config/              # 配置管理
│   │   ├── __init__.py
│   │   ├── base.py          # 基础配置
│   │   ├── llm.py           # LLM 配置
│   │   ├── tts.py           # TTS 配置
│   │   ├── server.py        # 服务器配置
│   │   └── vision.py        # 视觉配置
│   │
│   └── utils/               # 工具函数
│       ├── __init__.py
│       ├── logger.py        # 日志系统
│       ├── metrics.py       # 性能监控
│       ├── session_manager.py # 会话管理
│       ├── terminal_ui.py   # 终端 UI
│       └── helpers.py       # 辅助函数
│
├── handlers/                # API 处理器
│   ├── __init__.py
│   ├── llm_handler.py       # LLM 对话处理
│   ├── tts_handler.py       # TTS 语音合成处理
│   ├── asr_handler.py       # ASR 语音识别处理
│   ├── streaming_asr_handler.py # 流式 ASR 处理
│   ├── fdm_handler.py       # FDM 表情生成处理
│   ├── vision_handler.py    # 视觉情感分析处理
│   ├── rag_handler.py       # RAG 知识库处理
│   ├── session_handler.py   # 会话管理处理
│   ├── config_handler.py    # 配置管理处理
│   ├── static_handler.py    # 静态文件处理
│   └── llm_handler_utils.py # LLM 工具函数
│
├── models/                  # AI 模型文件
│   ├── ASR/                 # Whisper 模型
│   │   └── models/
│   │       └── large-v3/
│   │           ├── config.json
│   │           ├── model.bin
│   │           └── ...
│   │
│   └── FDM/                 # LAM 模型
│       └── LAM_Audio2Expression-main/
│           ├── configs/
│           ├── engines/
│           ├── models/
│           └── pretrained_models/
│
├── assets/                  # 资源文件
│   └── VRM/                 # VRM 模型和动画
│       ├── Donut-Chan.vrm
│       ├── Summer-Chan.vrm
│       ├── Test-Chan.vrm
│       └── animations/
│           ├── Idle_ArmsCrossed.json
│           ├── Idle_Waving.json
│           └── natural-idle.json
│
├── config/                  # 配置文件
│   ├── server_config.json   # 服务器配置
│   ├── llm_config.json      # LLM 配置
│   ├── tts_config.json      # TTS 配置
│   ├── vision_config.json   # 视觉配置
│   └── rag_config.json      # RAG 配置
│
├── output/                  # 输出目录（自动生成）
│   ├── audio/               # TTS 音频文件
│   └── expression/          # FDM 表情文件
│
└── rag/                     # RAG 知识库
    └── psychology_knowledge.md  # 心理学知识
```

## 核心功能

### 1. LLM 对话服务

支持多种大语言模型：
- MiniMax-M2.7
- MiniMax-M2.5
- 可扩展其他模型（GPT、Claude 等）

**特性**:
- 流式对话输出
- 对话历史管理
- 多配置切换
- 句子拆分优化

### 2. TTS 语音合成

使用 Azure Cognitive Services：
- 多种语音选择
- 情感化语音
- 语速/音调/音量调节

**支持的语音**:
- zh-CN-XiaoxiaoNeural (女声)
- zh-CN-YunxiNeural (男声)

**支持的情感**:
- neutral (中性)
- happy (开心)
- sad (悲伤)
- angry (生气)
- fearful (恐惧)

### 3. ASR 语音识别

使用 Whisper large-v3 模型：
- 高精度识别
- 支持中英文
- 流式识别
- 实时转录

### 4. FDM 面部表情生成

使用 LAM Audio2Expression 模型：
- 58 维表情参数
- 30 FPS 实时生成
- 自然的头部姿态
- 音频驱动表情

### 5. RAG 知识库

基于心理学知识库的检索增强：
- Markdown 文件管理
- 语义检索
- 上下文增强
- 动态索引更新

### 6. 视觉情感分析

分析图像中的情感：
- 7 种基本情感识别
- 情感强度分析
- 可配置情感映射

### 7. 会话管理

完整的对话会话管理：
- 创建/删除会话
- 消息历史保存
- 会话列表查询
- 会话名称自动命名

### 8. 配置管理

灵活的配置系统：
- 热更新配置
- 配置备份/恢复
- 多配置支持
- 活动配置切换

## 安装和运行

### 环境要求

- Python 3.10+
- 8GB+ RAM
- GPU 推荐（用于加速 ASR 和 FDM）
- 网络连接（用于 LLM 和 TTS API）

### 依赖安装

```bash
cd python_server
pip install -r requirements.txt
```

### 配置文件

编辑 `config/` 目录下的配置文件：

**llm_config.json**:
```json
{
  "active_config": "MiniMax-M2.7",
  "configs": {
    "MiniMax-M2.7": {
      "name": "MiniMax-M2.7",
      "api_key": "your-api-key",
      "base_url": "https://api.minimax.chat/v1",
      "model": "MiniMax-M2.7",
      "temperature": 0.7,
      "max_tokens": 1000
    }
  }
}
```

**tts_config.json**:
```json
{
  "active": "default",
  "configs": {
    "default": {
      "name": "default",
      "voice": "zh-CN-XiaoxiaoNeural",
      "emotion": "neutral",
      "rate": "+0%",
      "pitch": "+0Hz",
      "volume": "+0%"
    }
  }
}
```

### 启动服务器

```bash
python app.py
```

默认运行在：`http://127.0.0.1:8081`

### 服务器启动选项

```python
# 自定义端口
python app.py  # 默认 8081

# 或修改 config/server_config.json
{
  "host": "0.0.0.0",
  "port": 8081
}
```

## API 端点

### LLM 相关

```
POST /api/llm/chat              # 普通对话
POST /api/llm/chat/history      # 带历史记录的对话
POST /api/llm/chat/voice        # 语音对话
POST /api/llm/chat/stream       # 流式对话
GET  /api/llm/configs           # 获取 LLM 配置列表
GET  /api/llm/config/active     # 获取当前 LLM 配置
POST /api/llm/config/active     # 设置活动 LLM 配置
POST /api/llm/config            # 添加 LLM 配置
POST /api/llm/config/delete     # 删除 LLM 配置
POST /api/llm/test              # 测试 LLM 配置
```

### TTS 相关

```
POST /api/tts/synthesize        # TTS 语音合成
GET  /api/tts/configs           # 获取 TTS 配置列表
GET  /api/tts/config/active     # 获取当前 TTS 配置
POST /api/tts/config/active     # 设置活动 TTS 配置
POST /api/tts/config            # 添加 TTS 配置
POST /api/tts/config/delete     # 删除 TTS 配置
GET  /api/tts/emotions          # 获取情感预设
GET  /api/tts/voices            # 获取可用语音列表
```

### ASR 相关

```
POST /api/asr/transcribe        # 语音识别
POST /api/asr/stream/start      # 开始流式 ASR
POST /api/asr/stream/audio      # 发送音频块
POST /api/asr/stream/end        # 结束流式 ASR
POST /api/asr/simple-transcribe # 简单语音识别
```

### FDM 相关

```
POST /api/fdm/audio2expression  # 音频到表情转换
GET  /api/fdm/health            # FDM 健康检查
```

### RAG 相关

```
POST /api/rag/status            # 知识库状态
POST /api/rag/retrieve          # 检索知识
POST /api/rag/chat              # RAG 增强对话
POST /api/rag/upload            # 上传知识文件
GET  /api/rag/list              # 列出知识文件
GET  /api/rag/content           # 获取知识内容
POST /api/rag/delete            # 删除知识文件
POST /api/rag/rebuild           # 重建索引
```

### VRM 相关

```
GET  /api/vrm/list              # VRM 模型列表
GET  /api/vrm/animations/list   # 待机动画列表
POST /api/vrm/upload            # 上传 VRM 模型
GET  /vrm/{name}.vrm            # 获取 VRM 文件
```

### 会话管理

```
POST /api/chat/sessions         # 创建会话
GET  /api/chat/sessions         # 列出会话
GET  /api/chat/sessions/{id}    # 获取会话详情
PUT  /api/chat/sessions/{id}    # 更新会话名称
DELETE /api/chat/sessions/{id}  # 删除会话
```

### 配置管理

```
GET  /api/config/server         # 获取服务器配置
POST /api/config/server/update  # 更新服务器配置
GET  /api/config/backups        # 列出配置备份
POST /api/config/backup/create  # 创建备份
POST /api/config/backup/restore # 恢复备份
```

### 其他

```
GET  /api/health                # 健康检查
GET  /api/stats                 # 服务器统计
GET  /api/expression/list       # 表情文件列表
GET  /output/*                  # 获取输出文件
```

## 核心模块说明

### 1. LLM Handler

```python
# handlers/llm_handler.py
class LLMHandler:
    def handle_stream_chat(self, handler):
        """处理流式对话"""
        # 1. 获取配置
        # 2. 获取对话历史
        # 3. RAG 检索（可选）
        # 4. 调用 LLM API（流式）
        # 5. 句子拆分
        # 6. 并发执行 TTS 和 FDM
        # 7. 返回 SSE 流
```

### 2. TTS Handler

```python
# handlers/tts_handler.py
class TTSHandler:
    def handle_synthesize(self, handler):
        """处理 TTS 合成"""
        # 1. 解析请求
        # 2. 获取配置
        # 3. 调用 Azure TTS API
        # 4. 保存音频文件
        # 5. 返回音频 URL
```

### 3. FDM Handler

```python
# handlers/fdm_handler.py
class FDMHandler:
    def handle_audio2expression(self, handler):
        """处理音频到表情转换"""
        # 1. 加载音频
        # 2. 确保模型已加载
        # 3. 分段推理
        # 4. 后处理（平滑、姿态生成）
        # 5. 保存表情 JSON
        # 6. 返回表情 URL
```

### 4. Session Manager

```python
# core/utils/session_manager.py
class SessionManager:
    def create_session(self, name=None) -> str:
        """创建会话"""
    
    def add_message(self, session_id, role, content):
        """添加消息"""
    
    def load_session(self, session_id) -> dict:
        """加载会话"""
    
    def list_sessions(self) -> list:
        """列出所有会话"""
```

## 日志系统

使用彩色日志输出：

```python
from core.utils.logger import logger

logger.info("信息消息")
logger.warning("警告消息")
logger.error("错误消息")
logger.debug("调试消息")
```

日志格式：
```
[2024-01-01 12:00:00] [INFO] 消息内容
```

## 性能监控

### 请求追踪

```python
from core.utils.metrics import request_tracker

# 开始追踪
request_id = request_tracker.start_request(method, path, client_ip)

# 结束追踪
metrics = request_tracker.end_request(
    request_id,
    status_code,
    bytes_sent,
    error_message
)
```

### 性能监控

```python
from core.utils.metrics import performance_monitor

performance_monitor.record_request(
    duration_ms=duration,
    is_error=status_code >= 400
)

# 获取统计
stats = performance_monitor.get_stats()
```

## 配置管理

### 加载配置

```python
from core.config.llm import get_llm_config_manager

config_manager = get_llm_config_manager()
active_config = config_manager.get_active_config()
all_configs = config_manager.get_all_configs()
```

### 更新配置

```python
# 切换配置
config_manager.set_active_config("MiniMax-M2.5")

# 添加配置
from core.config.llm import LLMConfig

new_config = LLMConfig(
    name="GPT-4",
    api_key="sk-xxx",
    base_url="https://api.openai.com/v1",
    model="gpt-4"
)
config_manager.add_config(new_config)
```

## 错误处理

```python
from core.clients.llm import LLMError

try:
    response = client.chat(messages)
except LLMError as e:
    logger.error(f"LLM 错误：{e}")
    return error_response
except Exception as e:
    logger.error(f"未知错误：{e}")
    return error_response
```

## 部署

### Docker 部署

```bash
# 构建镜像
docker build -f Dockerfile.backend -t emotimate-backend .

# 运行容器
docker run -p 8081:8081 emotimate-backend
```

### Docker Compose

```bash
docker-compose up -d
```

### 生产环境建议

1. **使用反向代理**: Nginx 或 Apache
2. **启用 HTTPS**: 使用 Let's Encrypt 证书
3. **配置防火墙**: 只开放必要端口
4. **日志轮转**: 使用 logrotate
5. **监控告警**: Prometheus + Grafana
6. **自动备份**: 定期备份配置和数据

## 开发指南

### 添加新的 Handler

```python
# handlers/new_handler.py
from http.server import BaseHTTPRequestHandler

class NewHandler:
    def handle_request(self, handler: BaseHTTPRequestHandler):
        data = self._parse_json_body(handler)
        # 处理逻辑
        return handler._send_json_response({
            'success': True,
            'data': {}
        })
```

### 注册 Handler

```python
# app.py
from handlers.new_handler import NewHandler

class APIHandler(BaseHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        self.new_handler = NewHandler()
        super().__init__(*args, **kwargs)
    
    def do_POST(self):
        if self.path == '/api/new-endpoint':
            bytes_sent = self.new_handler.handle_request(self)
```

## 故障排查

### 常见问题

**Q: 服务器启动失败？**
- 检查端口是否被占用
- 检查 Python 版本是否 >= 3.10
- 检查依赖是否完整安装

**Q: LLM 请求失败？**
- 检查 API Key 是否正确
- 检查网络连接
- 查看日志中的详细错误

**Q: TTS 合成失败？**
- 检查 Azure 订阅是否有效
- 检查 SSML 格式
- 验证语音名称是否正确

**Q: FDM 表情生成慢？**
- 使用 GPU 加速
- 预加载模型
- 减小音频片段长度

### 查看日志

```bash
# 实时查看日志
tail -f logs/server.log

# 查看错误日志
grep ERROR logs/server.log
```

## 性能优化

### 模型预加载

```python
# app.py 启动时
logger.info("预加载模型...")

# 预加载 ASR
asr_handler = ASRHandler()
asr_handler._ensure_model_loaded()

# 预加载 FDM
fdm_handler = FDMHandler()
fdm_handler._ensure_model_loaded()
```

### 并发处理

```python
# 并发执行 TTS 和 FDM
async def process_sentence(sentence):
    tts_task = asyncio.create_task(tts_synthesize(sentence))
    fdm_task = asyncio.create_task(fdm_generate(sentence))
    return await asyncio.gather(tts_task, fdm_task)
```

### 缓存策略

```python
from functools import lru_cache

@lru_cache(maxsize=100)
def cached_tts_synthesize(text_hash, text):
    return tts_synthesize(text)
```

## 安全建议

1. **API Key 保护**: 使用环境变量，不要提交到版本控制
2. **输入验证**: 限制输入长度，防止注入攻击
3. **CORS 配置**: 限制跨域访问
4. **速率限制**: 防止 API 滥用
5. **日志脱敏**: 不记录敏感信息

## 测试

### 单元测试

```bash
python -m pytest tests/
```

### API 测试

```bash
# 测试健康检查
curl http://localhost:8081/api/health

# 测试对话
curl -X POST http://localhost:8081/api/chat/stream \
  -H "Content-Type: application/json" \
  -d '{"message": "你好"}'
```

## 许可证

MIT License

## 贡献

欢迎提交 Issue 和 Pull Request！

## 联系方式

- 项目地址：https://github.com/164321595/EmotiMate
- 问题反馈：https://github.com/164321595/EmotiMate/issues
- 邮箱：164321595@qq.com
