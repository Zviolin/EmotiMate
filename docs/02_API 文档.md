# API 文档

## 概述

EmotiMate 使用 RESTful API 进行前后端通信。所有 API 端点都基于 HTTP 协议，默认端口为 `8081`。

### 基础信息

- **基础 URL**: `http://127.0.0.1:8081`
- **数据格式**: JSON
- **字符编码**: UTF-8
- **CORS**: 支持跨域请求

### 响应格式

#### 成功响应
```json
{
  "success": true,
  "data": {},
  "message": "操作成功"
}
```

#### 错误响应
```json
{
  "success": false,
  "error": "错误信息",
  "status_code": 400
}
```

---

## 聊天相关 API

### 1. 流式对话

**端点**: `POST /api/chat/stream`

**描述**: 与 LLM 进行流式对话，支持 TTS 和表情生成

**请求参数**:
```json
{
  "message": "你好",
  "session_id": "会话 ID（可选）",
  "config_name": "LLM 配置名称（可选）",
  "use_rag": true
}
```

**响应**: SSE 流式响应
```
data: {"content": "你", "audio_url": null}
data: {"content": "好", "audio_url": "/output/audio/tts_xxx.mp3"}
data: {"content": "！", "audio_url": null}
data: [DONE]
```

**使用示例**:
```typescript
const response = await fetch('http://127.0.0.1:8081/api/chat/stream', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    message: '你好',
    use_rag: false
  })
});

const reader = response.body.getReader();
const decoder = new TextDecoder();

while (true) {
  const { done, value } = await reader.read();
  if (done) break;
  
  const chunk = decoder.decode(value);
  const lines = chunk.split('\n');
  
  for (const line of lines) {
    if (line.startsWith('data: ')) {
      const data = line.slice(6);
      const parsed = JSON.parse(data);
      console.log(parsed.content);
    }
  }
}
```

---

### 2. 会话管理

#### 2.1 创建会话

**端点**: `POST /api/chat/sessions`

**请求参数**:
```json
{
  "name": "会话名称（可选）"
}
```

**响应**:
```json
{
  "success": true,
  "session_id": "uuid-string",
  "message": "会话创建成功"
}
```

#### 2.2 获取会话列表

**端点**: `GET /api/chat/sessions`

**响应**:
```json
{
  "success": true,
  "sessions": [
    {
      "session_id": "uuid-1",
      "name": "会话 1",
      "created_at": "2024-01-01T00:00:00",
      "updated_at": "2024-01-01T00:00:00"
    }
  ]
}
```

#### 2.3 获取会话详情

**端点**: `GET /api/chat/sessions/:id`

**响应**:
```json
{
  "success": true,
  "session": {
    "session_id": "uuid-1",
    "name": "会话 1",
    "messages": [
      {
        "role": "user",
        "content": "你好",
        "timestamp": "2024-01-01T00:00:00"
      },
      {
        "role": "assistant",
        "content": "你好！有什么可以帮助你的？",
        "timestamp": "2024-01-01T00:00:01"
      }
    ]
  }
}
```

#### 2.4 更新会话名称

**端点**: `PUT /api/chat/sessions/:id`

**请求参数**:
```json
{
  "name": "新的会话名称"
}
```

#### 2.5 删除会话

**端点**: `DELETE /api/chat/sessions/:id`

**响应**:
```json
{
  "success": true,
  "message": "会话已删除"
}
```

---

## LLM 配置 API

### 3.1 获取 LLM 配置列表

**端点**: `GET /api/llm/configs`

**响应**:
```json
{
  "active_config": "MiniMax-M2.7",
  "configs": {
    "MiniMax-M2.7": {
      "name": "MiniMax-M2.7",
      "model": "MiniMax-M2.7",
      "base_url": "https://api.minimax.chat/v1",
      "temperature": 0.7,
      "max_tokens": 1000,
      "has_api_key": true
    }
  },
  "supported_models": ["MiniMax-M2.7", "MiniMax-M2.5"]
}
```

### 3.2 获取当前活动配置

**端点**: `GET /api/llm/config/active`

**响应**:
```json
{
  "name": "MiniMax-M2.7",
  "model": "MiniMax-M2.7",
  "base_url": "https://api.minimax.chat/v1",
  "temperature": 0.7,
  "max_tokens": 1000,
  "has_api_key": true
}
```

### 3.3 设置活动配置

**端点**: `POST /api/llm/config/active`

**请求参数**:
```json
{
  "name": "MiniMax-M2.5"
}
```

### 3.4 添加 LLM 配置

**端点**: `POST /api/llm/config`

**请求参数**:
```json
{
  "name": "自定义配置",
  "api_key": "sk-xxx",
  "base_url": "https://api.example.com/v1",
  "model": "gpt-4",
  "temperature": 0.7,
  "max_tokens": 1000,
  "timeout": 30
}
```

### 3.5 删除 LLM 配置

**端点**: `POST /api/llm/config/delete`

**请求参数**:
```json
{
  "name": "配置名称"
}
```

### 3.6 测试 LLM 配置

**端点**: `POST /api/llm/test`

**请求参数**:
```json
{
  "config_name": "配置名称"
}
```

---

## TTS 配置 API

### 4.1 获取 TTS 配置列表

**端点**: `GET /api/tts/configs`

**响应**:
```json
{
  "success": true,
  "configs": {
    "default": {
      "name": "default",
      "voice": "zh-CN-XiaoxiaoNeural",
      "rate": "+0%",
      "pitch": "+0Hz",
      "volume": "+0%",
      "emotion": "neutral",
      "output_dir": "output/audio"
    }
  },
  "emotions": ["neutral", "happy", "sad", "angry", "fearful"],
  "voices": ["zh-CN-XiaoxiaoNeural", "zh-CN-YunxiNeural"],
  "active_config": "default"
}
```

### 4.2 获取 TTS 活动配置

**端点**: `GET /api/tts/config/active`

### 4.3 设置 TTS 活动配置

**端点**: `POST /api/tts/config/active`

**请求参数**:
```json
{
  "config_name": "default"
}
```

### 4.4 添加 TTS 配置

**端点**: `POST /api/tts/config`

**请求参数**:
```json
{
  "name": "情感语音",
  "voice": "zh-CN-XiaoxiaoNeural",
  "emotion": "happy",
  "rate": "+10%",
  "pitch": "+5Hz",
  "volume": "+5%"
}
```

### 4.5 删除 TTS 配置

**端点**: `POST /api/tts/config/delete`

**请求参数**:
```json
{
  "name": "配置名称"
}
```

### 4.6 TTS 语音合成

**端点**: `POST /api/tts/synthesize`

**请求参数**:
```json
{
  "text": "你好，这是测试文本",
  "config_name": "default",
  "emotion": "neutral"
}
```

**响应**:
```json
{
  "success": true,
  "audio_url": "/output/audio/tts_xxx.mp3",
  "duration": 3.5
}
```

---

## 语音识别 API (ASR)

### 5.1 语音识别

**端点**: `POST /api/asr/transcribe`

**请求**: 音频文件（multipart/form-data）

**响应**:
```json
{
  "success": true,
  "text": "识别的文本内容",
  "language": "zh",
  "duration": 5.2
}
```

### 5.2 流式 ASR 会话

#### 5.2.1 开始会话

**端点**: `POST /api/asr/stream/start`

**响应**:
```json
{
  "success": true,
  "session_id": "asr-session-id"
}
```

#### 5.2.2 发送音频块

**端点**: `POST /api/asr/stream/audio`

**请求参数**:
```json
{
  "session_id": "asr-session-id",
  "audio_chunk": "base64 编码的 PCM 数据"
}
```

**响应**:
```json
{
  "success": true,
  "partial_text": "部分识别结果",
  "is_final": false
}
```

#### 5.2.3 结束会话

**端点**: `POST /api/asr/stream/end`

**请求参数**:
```json
{
  "session_id": "asr-session-id"
}
```

**响应**:
```json
{
  "success": true,
  "final_text": "最终识别结果"
}
```

### 5.3 简单语音识别

**端点**: `POST /api/asr/simple-transcribe`

**请求**: 音频文件

**响应**: 直接返回识别文本

---

## 面部表情生成 API (FDM)

### 6.1 音频到表情转换

**端点**: `POST /api/fdm/audio2expression`

**请求参数**:
```json
{
  "audio_url": "/output/audio/tts_xxx.mp3",
  "output_name": "fdm_expression_xxx"
}
```

**响应**:
```json
{
  "success": true,
  "expression_url": "/output/expression/fdm_expression_xxx.json",
  "audio_url": "/output/audio/fdm_expression_xxx.mp3",
  "duration": 3.5,
  "frame_count": 105,
  "fps": 30
}
```

**表情数据格式**:
```json
{
  "names": ["browDownLeft", "browDownRight", ..., "trans_z"],
  "metadata": {
    "fps": 30,
    "frame_count": 105,
    "dimension": 58,
    "duration": 3.5
  },
  "frames": [
    {
      "weights": [0.1, 0.2, ...],
      "pose": [0.0, 0.0, 0.0],
      "trans": [0.0, 0.0, 0.0],
      "time": 0.033,
      "blendShapes": {
        "browDownLeft": 0.1,
        "browDownRight": 0.2
      }
    }
  ]
}
```

### 6.2 健康检查

**端点**: `GET /api/fdm/health`

**响应**:
```json
{
  "status": "healthy",
  "model_loaded": true
}
```

---

## 视觉情感分析 API

### 7.1 分析图像情感（Base64）

**端点**: `POST /api/vision/analyze`

**请求参数**:
```json
{
  "image_base64": "data:image/jpeg;base64,/9j/4AAQ...",
  "config_name": "default"
}
```

**响应**:
```json
{
  "success": true,
  "emotions": {
    "happy": 0.8,
    "neutral": 0.15,
    "sad": 0.05
  },
  "dominant_emotion": "happy"
}
```

### 7.2 分析图像文件

**端点**: `POST /api/vision/analyze/file`

**请求**: 图像文件（multipart/form-data）

### 7.3 获取情感类型列表

**端点**: `GET /api/vision/emotions`

**响应**:
```json
{
  "success": true,
  "emotions": ["neutral", "happy", "sad", "angry", "surprised", "fearful", "disgusted"]
}
```

### 7.4 视觉配置管理

类似 LLM/TTS 配置管理，包括：
- `GET /api/vision/configs` - 获取配置列表
- `GET /api/vision/config/active` - 获取活动配置
- `POST /api/vision/config/active` - 设置活动配置
- `POST /api/vision/config` - 添加配置
- `POST /api/vision/config/delete` - 删除配置
- `POST /api/vision/reset` - 重置状态

---

## RAG 知识库 API

### 8.1 获取知识库状态

**端点**: `POST /api/rag/status`

**响应**:
```json
{
  "success": true,
  "indexed_files": 1,
  "total_chunks": 150,
  "status": "ready"
}
```

### 8.2 检索知识库

**端点**: `POST /api/rag/retrieve`

**请求参数**:
```json
{
  "query": "焦虑是什么？",
  "similarity_threshold": 0.7,
  "max_chunks": 5
}
```

**响应**:
```json
{
  "success": true,
  "chunks": [
    {
      "text": "焦虑是一种情绪状态...",
      "score": 0.92,
      "source": "psychology_knowledge.md"
    }
  ]
}
```

### 8.3 RAG 增强对话

**端点**: `POST /api/rag/chat`

**请求参数**:
```json
{
  "message": "我最近感到很焦虑",
  "session_id": "会话 ID"
}
```

**响应**: 流式对话响应

### 8.4 上传知识文件

**端点**: `POST /api/rag/upload`

**请求**: Markdown 文件（multipart/form-data）

**响应**:
```json
{
  "success": true,
  "filename": "new_knowledge.md",
  "message": "文件上传成功，索引已更新"
}
```

### 8.5 获取知识文件列表

**端点**: `GET /api/rag/list`

**响应**:
```json
{
  "success": true,
  "files": [
    {
      "name": "psychology_knowledge.md",
      "path": "rag/psychology_knowledge.md",
      "size": 10240,
      "created_at": "2024-01-01T00:00:00"
    }
  ]
}
```

### 8.6 获取知识文件内容

**端点**: `GET /api/rag/content`

**请求参数**:
```json
{
  "filename": "psychology_knowledge.md"
}
```

**响应**:
```json
{
  "success": true,
  "content": "# 心理学知识\n\n## 焦虑\n焦虑是一种..."
}
```

### 8.7 删除知识文件

**端点**: `POST /api/rag/delete`

**请求参数**:
```json
{
  "filename": "psychology_knowledge.md"
}
```

### 8.8 重建索引

**端点**: `POST /api/rag/rebuild`

**响应**:
```json
{
  "success": true,
  "message": "索引重建成功",
  "indexed_files": 1,
  "total_chunks": 150
}
```

---

## VRM 模型 API

### 9.1 获取 VRM 模型列表

**端点**: `GET /api/vrm/list`

**响应**:
```json
{
  "success": true,
  "models": [
    {
      "name": "Donut-Chan",
      "url": "/vrm/Donut-Chan.vrm",
      "thumbnail": "/assets/VRM/thumbnails/donut.png"
    },
    {
      "name": "Summer-Chan",
      "url": "/vrm/Summer-Chan.vrm"
    }
  ]
}
```

### 9.2 获取待机动画列表

**端点**: `GET /api/vrm/animations/list`

**响应**:
```json
{
  "success": true,
  "animations": [
    {
      "name": "Idle_ArmsCrossed",
      "url": "/assets/VRM/animations/Idle_ArmsCrossed.json"
    },
    {
      "name": "Idle_Waving",
      "url": "/assets/VRM/animations/Idle_Waving.json"
    }
  ]
}
```

### 9.3 上传 VRM 模型

**端点**: `POST /api/vrm/upload`

**请求**: VRM 文件（multipart/form-data）

**响应**:
```json
{
  "success": true,
  "model_name": "New-Model",
  "url": "/vrm/New-Model.vrm"
}
```

---

## 表情文件 API

### 10.1 获取表情文件列表

**端点**: `GET /api/expression/list`

**响应**:
```json
{
  "files": [
    {
      "name": "fdm_expression_xxx.json",
      "path": "/output/expression/fdm_expression_xxx.json",
      "audioPath": "/output/audio/fdm_expression_xxx.mp3"
    }
  ],
  "count": 10
}
```

---

## 配置管理 API

### 11.1 获取服务器配置

**端点**: `GET /api/config/server`

**响应**:
```json
{
  "host": "0.0.0.0",
  "port": 8081,
  "debug": false,
  "fdm_api": {
    "base_url": "http://127.0.0.1:8081",
    "timeout": 60
  }
}
```

### 11.2 更新服务器配置

**端点**: `POST /api/config/server/update`

### 11.3 配置备份管理

- `GET /api/config/backups` - 列出备份
- `POST /api/config/backup/create` - 创建备份
- `POST /api/config/backup/restore` - 恢复备份
- `POST /api/config/backup/delete` - 删除备份

---

## 服务器统计 API

### 12.1 健康检查

**端点**: `GET /api/health`

**响应**:
```json
{
  "status": "healthy",
  "service": "VRM Model Server",
  "version": "1.2.0"
}
```

### 12.2 获取服务器统计

**端点**: `GET /api/stats`

**响应**:
```json
{
  "server": {
    "name": "VRM Model Server",
    "version": "1.2.0",
    "uptime": "2h 30m 15s"
  },
  "requests": {
    "total": 1250,
    "active": 5,
    "success_rate": 98.5
  },
  "performance": {
    "avg_response_time": 245.3,
    "p95_response_time": 520.1
  }
}
```

---

## 错误码说明

| 错误码 | 说明 |
|--------|------|
| 200 | 成功 |
| 400 | 请求参数错误 |
| 404 | 资源不存在 |
| 500 | 服务器内部错误 |
| 503 | 服务不可用 |

---

## 最佳实践

### 1. 错误处理
```typescript
try {
  const response = await fetch('/api/chat/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: '你好' })
  });
  
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.message || '请求失败');
  }
  
  // 处理响应...
} catch (error) {
  console.error('API 错误:', error);
  // 显示错误提示给用户
}
```

### 2. 会话管理
```typescript
// 创建新会话
const session = await createSession({ name: '新对话' });

// 在后续请求中使用 session_id
await sendMessage({
  message: '你好',
  session_id: session.session_id
});
```

### 3. 流式响应处理
```typescript
const processStream = async (response: Response) => {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    
    const chunk = decoder.decode(value);
    const lines = chunk.split('\n');
    
    for (const line of lines) {
      if (line.startsWith('data: ')) {
        const data = line.slice(6);
        if (data === '[DONE]') continue;
        
        try {
          const parsed = JSON.parse(data);
          // 处理数据块
          handleChunk(parsed);
        } catch (e) {
          console.error('解析流数据失败:', e);
        }
      }
    }
  }
};
```

### 4. 音频播放
```typescript
// 使用 Audio API 播放
const audio = new Audio(audioUrl);
audio.play();

// 或使用自定义播放器
const { play } = useAudioPlayer();
play(`${API_BASE}${audioUrl}`);
```

---

## 性能优化建议

1. **使用流式 API**: 对于长文本回复，使用 `/api/chat/stream` 可以获得更好的用户体验
2. **会话复用**: 同一对话主题应复用 session_id，减少上下文丢失
3. **批量操作**: 上传多个文件时，考虑批量处理
4. **缓存配置**: 前端应缓存配置信息，避免频繁请求
5. **错误重试**: 网络错误时应实现指数退避重试机制
