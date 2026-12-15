# JSON 配置文件文档

## 1. 概述

EmotiMate 使用 JSON 格式存储所有配置信息。本文档详细介绍各个配置文件的作用、结构和配置项。

## 2. 配置文件目录

```
python_server/config/
├── server_config.json      # 服务器配置
├── llm_config.json         # LLM 配置
├── tts_config.json         # TTS 配置
├── vision_config.json      # 视觉配置
├── rag_config.json         # RAG 配置
└── bubble_layout_config.json # 气泡布局配置
```

## 3. server_config.json

### 3.1 文件路径
`python_server/config/server_config.json`

### 3.2 配置结构

```json
{
  "host": "0.0.0.0",
  "port": 8081,
  "debug": false,
  "fdm_api": {
    "base_url": "http://127.0.0.1:8081",
    "audio2expression_endpoint": "/api/fdm/audio2expression",
    "timeout": 60
  },
  "security": {
    "enable_input_validation": true,
    "mask_sensitive_logs": true,
    "max_text_length": 10000
  },
  "temporary_files": {
    "cleanup_interval": 3600,
    "max_age_seconds": 7200
  }
}
```

### 3.3 配置项说明

| 配置项 | 类型 | 默认值 | 必填 | 说明 |
|--------|------|--------|------|------|
| `host` | string | "0.0.0.0" | ✓ | 服务器监听地址 |
| `port` | int | 8081 | ✓ | 服务器端口 |
| `debug` | boolean | false | ✗ | 调试模式 |
| `fdm_api.base_url` | string | "http://127.0.0.1:8081" | ✗ | FDM API 基础 URL |
| `fdm_api.audio2expression_endpoint` | string | "/api/fdm/audio2expression" | ✗ | 表情生成端点 |
| `fdm_api.timeout` | int | 60 | ✗ | FDM 请求超时（秒） |
| `security.enable_input_validation` | boolean | true | ✗ | 启用输入验证 |
| `security.mask_sensitive_logs` | boolean | true | ✗ | 日志脱敏 |
| `security.max_text_length` | int | 10000 | ✗ | 最大文本长度 |
| `temporary_files.cleanup_interval` | int | 3600 | ✗ | 清理间隔（秒） |
| `temporary_files.max_age_seconds` | int | 7200 | ✗ | 临时文件最大存活时间（秒） |

### 3.4 使用示例

```python
from core.config.server import get_server_config

config = get_server_config()
print(f"Server running on {config['host']}:{config['port']}")
print(f"Debug mode: {config['debug']}")
```

## 4. llm_config.json

### 4.1 文件路径
`python_server/config/llm_config.json`

### 4.2 配置结构

```json
{
  "_comment": "LLM 配置文件",
  "active_config": "MiniMax-M2.7",
  "configs": {
    "MiniMax-M2.7": {
      "name": "MiniMax-M2.7",
      "api_key": "sk-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
      "base_url": "https://api.minimax.chat/v1",
      "model": "MiniMax-M2.7",
      "temperature": 0.7,
      "max_tokens": 1000,
      "timeout": 30
    },
    "MiniMax-M2.5": {
      "name": "MiniMax-M2.5",
      "api_key": "sk-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
      "base_url": "https://api.minimax.chat/v1",
      "model": "MiniMax-M2.5",
      "temperature": 0.7,
      "max_tokens": 1000,
      "timeout": 30
    },
    "GPT-4": {
      "name": "GPT-4",
      "api_key": "sk-your-openai-api-key",
      "base_url": "https://api.openai.com/v1",
      "model": "gpt-4",
      "temperature": 0.7,
      "max_tokens": 2000,
      "timeout": 60
    }
  }
}
```

### 4.3 配置项说明

#### 顶层配置

| 配置项 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| `active_config` | string | ✓ | 当前活动的配置名称 |
| `configs` | object | ✓ | 所有 LLM 配置的集合 |

#### 单个 LLM 配置

| 配置项 | 类型 | 默认值 | 必填 | 说明 |
|--------|------|--------|------|------|
| `name` | string | - | ✓ | 配置名称（唯一标识） |
| `api_key` | string | - | ✓ | API 密钥 |
| `base_url` | string | - | ✓ | API 基础 URL |
| `model` | string | - | ✓ | 模型名称 |
| `temperature` | float | 0.7 | ✗ | 温度（0.0-2.0） |
| `max_tokens` | int | 1000 | ✗ | 最大 token 数 |
| `timeout` | int | 30 | ✗ | 请求超时（秒） |

### 4.4 配置管理

#### 4.4.1 获取配置

```python
from core.config.llm import get_llm_config_manager

config_manager = get_llm_config_manager()

# 获取所有配置
all_configs = config_manager.get_all_configs()

# 获取当前活动配置
active_config = config_manager.get_active_config()

# 获取指定配置
specific_config = config_manager.get_config("MiniMax-M2.7")
```

#### 4.4.2 切换配置

```python
# 切换到指定配置
success = config_manager.set_active_config("GPT-4")

if success:
    print("配置切换成功")
else:
    print("配置不存在")
```

#### 4.4.3 添加配置

```python
from core.config.llm import LLMConfig

new_config = LLMConfig(
    name="Claude-3",
    api_key="your-anthropic-api-key",
    base_url="https://api.anthropic.com/v1",
    model="claude-3-opus-20240229",
    temperature=0.5,
    max_tokens=4096,
    timeout=120
)

config_manager.add_config(new_config)
```

#### 4.4.4 删除配置

```python
# 删除配置（不能删除当前活动配置）
config_manager.remove_config("MiniMax-M2.5")
```

### 4.5 环境变量支持

建议在 `.env` 文件中存储 API Key：

```bash
# .env
MINIMAX_API_KEY=sk-xxx
OPENAI_API_KEY=sk-xxx
ANTHROPIC_API_KEY=sk-ant-xxx
```

然后在配置中引用：

```json
{
  "configs": {
    "GPT-4": {
      "name": "GPT-4",
      "api_key": "${OPENAI_API_KEY}",
      "base_url": "https://api.openai.com/v1",
      "model": "gpt-4"
    }
  }
}
```

## 5. tts_config.json

### 5.1 文件路径
`python_server/config/tts_config.json`

### 5.2 配置结构

```json
{
  "_comment": "TTS 配置文件",
  "active": "default",
  "configs": {
    "default": {
      "name": "default",
      "voice": "zh-CN-XiaoxiaoNeural",
      "rate": "+0%",
      "pitch": "+0Hz",
      "volume": "+0%",
      "emotion": "neutral",
      "output_dir": "output/audio"
    },
    "emotional": {
      "name": "emotional",
      "voice": "zh-CN-XiaoxiaoNeural",
      "rate": "+10%",
      "pitch": "+5Hz",
      "volume": "+5%",
      "emotion": "happy",
      "output_dir": "output/audio"
    }
  }
}
```

### 5.3 配置项说明

| 配置项 | 类型 | 默认值 | 必填 | 说明 |
|--------|------|--------|------|------|
| `active` | string | "default" | ✓ | 当前活动的配置名称 |
| `configs` | object | - | ✓ | 所有 TTS 配置的集合 |

#### 单个 TTS 配置

| 配置项 | 类型 | 默认值 | 必填 | 说明 |
|--------|------|--------|------|------|
| `name` | string | - | ✓ | 配置名称 |
| `voice` | string | "zh-CN-XiaoxiaoNeural" | ✗ | 语音名称 |
| `rate` | string | "+0%" | ✗ | 语速（-50% 到 +100%） |
| `pitch` | string | "+0Hz" | ✗ | 音调（-50Hz 到 +50Hz） |
| `volume` | string | "+0%" | ✗ | 音量（-100% 到 +100%） |
| `emotion` | string | "neutral" | ✗ | 情感类型 |
| `output_dir` | string | "output/audio" | ✗ | 输出目录 |

### 5.4 支持的语音

```
中文语音:
- zh-CN-XiaoxiaoNeural (女声)
- zh-CN-YunxiNeural (男声)
- zh-CN-YunjianNeural (男声)
- zh-CN-XiaoyiNeural (女声)

英文语音:
- en-US-JennyNeural (女声)
- en-US-GuyNeural (男声)
- en-US-AriaNeural (女声)

日文语音:
- ja-JP-NanamiNeural (女声)
- ja-JP-KeitaNeural (男声)
```

### 5.5 支持的情感

```
- neutral (中性)
- happy (开心)
- sad (悲伤)
- angry (生气)
- fearful (恐惧)
- excited (兴奋)
- friendly (友好)
- hopeful (充满希望)
- shouting (喊叫)
- whispering (低语)
- embarrassed (尴尬)
- depressed (沮丧)
```

## 6. vision_config.json

### 6.1 文件路径
`python_server/config/vision_config.json`

### 6.2 配置结构

```json
{
  "_comment": "视觉情感配置文件",
  "active": "default",
  "configs": {
    "default": {
      "name": "default",
      "api_key": "${VISION_API_KEY}",
      "base_url": "https://api.example.com/v1",
      "model": "emotion-analysis-v1",
      "emotions": ["neutral", "happy", "sad", "angry", "surprised", "fearful", "disgusted"],
      "threshold": 0.6,
      "timeout": 30
    }
  },
  "emotion_mapping": {
    "happy": ["高兴", "开心", "快乐"],
    "sad": ["悲伤", "难过", "伤心"],
    "angry": ["生气", "愤怒", "恼怒"],
    "surprised": ["惊讶", "吃惊"],
    "fearful": ["恐惧", "害怕"],
    "disgusted": ["厌恶", "讨厌"]
  }
}
```

### 6.3 配置项说明

| 配置项 | 类型 | 默认值 | 必填 | 说明 |
|--------|------|--------|------|------|
| `active` | string | "default" | ✓ | 当前活动的配置名称 |
| `configs` | object | - | ✓ | 所有视觉配置的集合 |
| `emotion_mapping` | object | - | ✗ | 情感映射（用于中文识别） |

#### 单个视觉配置

| 配置项 | 类型 | 默认值 | 必填 | 说明 |
|--------|------|--------|------|------|
| `name` | string | - | ✓ | 配置名称 |
| `api_key` | string | - | ✓ | API 密钥 |
| `base_url` | string | - | ✓ | API 基础 URL |
| `model` | string | - | ✓ | 模型名称 |
| `emotions` | array | - | ✗ | 支持的情感列表 |
| `threshold` | float | 0.6 | ✗ | 置信度阈值 |
| `timeout` | int | 30 | ✗ | 请求超时（秒） |

## 7. rag_config.json

### 7.1 文件路径
`python_server/config/rag_config.json`

### 7.2 配置结构

```json
{
  "_comment": "RAG 知识库配置文件",
  "active": "default",
  "enabled": true,
  "storage": {
    "base_path": "rag",
    "files_directory": "rag",
    "allowed_types": [".md"],
    "max_file_size": 10485760,
    "description": "知识库文件存储目录，仅支持 Markdown(.md) 格式"
  },
  "configs": {
    "default": {
      "name": "default",
      "description": "默认 RAG 检索配置",
      "retrieval": {
        "similarity_threshold": 0.7,
        "max_retrieved_chunks": 5,
        "chunk_size": 600,
        "chunk_overlap": 100
      },
      "keywords": [
        "焦虑", "抑郁", "压力", "孤独", "考试", "学习",
        "工作", "失眠", "生病", "孩子", "老人", "青少年"
      ]
    }
  },
  "features": {
    "upload": {
      "enabled": true,
      "allowed_extensions": [".md"],
      "description": "允许上传 Markdown 文档到 rag 目录"
    },
    "delete": {
      "enabled": true,
      "description": "允许删除 rag 目录下的已存在文档"
    },
    "list": {
      "enabled": true,
      "description": "列出 rag 目录下所有知识库文件"
    }
  },
  "sources": {
    "_comment": "当前已注册的知识库文件列表（由系统自动维护）",
    "registered_files": [
      {
        "name": "psychology_knowledge.md",
        "path": "rag/psychology_knowledge.md",
        "type": "markdown",
        "description": "心理学知识库"
      }
    ]
  },
  "similarity_threshold": 0.7,
  "max_retrieved_chunks": 5
}
```

### 7.3 配置项说明

| 配置项 | 类型 | 默认值 | 必填 | 说明 |
|--------|------|--------|------|------|
| `active` | string | "default" | ✓ | 当前活动的配置名称 |
| `enabled` | boolean | true | ✗ | 是否启用 RAG |
| `storage.base_path` | string | "rag" | ✗ | 存储基础路径 |
| `storage.files_directory` | string | "rag" | ✗ | 文件目录 |
| `storage.allowed_types` | array | [".md"] | ✗ | 允许的文件类型 |
| `storage.max_file_size` | int | 10MB | ✗ | 最大文件大小（字节） |
| `configs.default.retrieval` | object | - | ✗ | 检索配置 |
| `features` | object | - | ✗ | 功能开关配置 |

## 8. bubble_layout_config.json

### 8.1 文件路径
`python_server/config/bubble_layout_config.json`

### 8.2 配置结构

```json
{
  "_comment": "对话气泡布局配置",
  "layout": {
    "max_width": 600,
    "min_width": 200,
    "padding": 16,
    "margin": 8,
    "border_radius": 12,
    "user": {
      "background_color": "#007bff",
      "text_color": "#ffffff",
      "align": "right"
    },
    "assistant": {
      "background_color": "#f0f0f0",
      "text_color": "#333333",
      "align": "left"
    }
  }
}
```

### 8.3 配置项说明

| 配置项 | 类型 | 默认值 | 必填 | 说明 |
|--------|------|--------|------|------|
| `layout.max_width` | int | 600 | ✗ | 气泡最大宽度（px） |
| `layout.min_width` | int | 200 | ✗ | 气泡最小宽度（px） |
| `layout.padding` | int | 16 | ✗ | 内边距（px） |
| `layout.margin` | int | 8 | ✗ | 外边距（px） |
| `layout.border_radius` | int | 12 | ✗ | 圆角半径（px） |
| `layout.user` | object | - | ✗ | 用户气泡样式 |
| `layout.assistant` | object | - | ✗ | 助手气泡样式 |

## 9. 配置管理最佳实践

### 9.1 配置验证

```python
# core/config/validator.py
from pydantic import BaseModel, validator

class LLMConfigModel(BaseModel):
    name: str
    api_key: str
    base_url: str
    model: str
    temperature: float = 0.7
    max_tokens: int = 1000
    timeout: int = 30
    
    @validator('temperature')
    def validate_temperature(cls, v):
        if not 0.0 <= v <= 2.0:
            raise ValueError('temperature must be between 0.0 and 2.0')
        return v
    
    @validator('max_tokens')
    def validate_max_tokens(cls, v):
        if v < 1 or v > 100000:
            raise ValueError('max_tokens must be between 1 and 100000')
        return v

# 使用
config = LLMConfigModel(**config_dict)
```

### 9.2 配置热更新

```python
# core/config/watcher.py
import json
from pathlib import Path
from watchdog.observers import Observer
from watchdog.events import FileSystemEventHandler

class ConfigWatcher(FileSystemEventHandler):
    def __init__(self, config_path: str, callback):
        self.config_path = Path(config_path)
        self.callback = callback
    
    def on_modified(self, event):
        if Path(event.src_path) == self.config_path:
            with open(self.config_path, 'r', encoding='utf-8') as f:
                new_config = json.load(f)
            self.callback(new_config)

# 使用
def on_config_update(new_config):
    print("配置已更新")
    # 重新加载配置

watcher = ConfigWatcher('config/llm_config.json', on_config_update)
observer = Observer()
observer.schedule(watcher, path='config/', recursive=False)
observer.start()
```

### 9.3 配置备份

```python
# core/config/backup.py
import shutil
from datetime import datetime
from pathlib import Path

def create_backup(config_name: str):
    """创建配置备份"""
    config_path = Path(f'config/{config_name}.json')
    backup_dir = Path('config/backups')
    backup_dir.mkdir(exist_ok=True)
    
    timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
    backup_path = backup_dir / f'{config_name}_{timestamp}.backup.json'
    
    shutil.copy(config_path, backup_path)
    print(f"配置已备份：{backup_path}")

def restore_backup(backup_path: str):
    """恢复配置备份"""
    config_name = backup_path.split('_')[0]
    config_path = Path(f'config/{config_name}.json')
    
    shutil.copy(backup_path, config_path)
    print(f"配置已恢复：{config_path}")
```

## 10. 故障排查

### 10.1 常见问题

**问题 1**: 配置文件加载失败

**原因**:
- JSON 格式错误
- 文件路径不正确
- 文件编码问题

**解决**:
- 使用 JSON 验证器检查格式
- 确认文件路径正确
- 使用 UTF-8 编码保存文件

**问题 2**: 配置不生效

**原因**:
- 配置名称错误
- 缓存未刷新
- 服务未重启

**解决**:
- 检查配置名称拼写
- 清除缓存
- 重启服务

**问题 3**: API Key 无效

**原因**:
- API Key 过期
- API Key 复制错误
- 环境变量未设置

**解决**:
- 更新 API Key
- 重新复制 API Key（注意不要有多余空格）
- 检查环境变量

### 10.2 配置检查清单

```bash
# 检查配置文件是否存在
ls config/*.json

# 检查 JSON 格式
python -m json.tool config/llm_config.json

# 检查文件编码
file -i config/llm_config.json

# 检查 API Key 是否设置
echo $MINIMAX_API_KEY
```

---

以上是 EmotiMate JSON 配置文件的完整文档。
