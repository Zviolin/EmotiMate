# EmotiMate - 情感化虚拟人对话系统

<div align="center">

![EmotiMate](https://img.shields.io/badge/EmotiMate-Virtual%20Human-blue)
![License](https://img.shields.io/badge/license-MIT-green)
![Python](https://img.shields.io/badge/Python-3.10+-blue)
![React](https://img.shields.io/badge/React-19-blue)
![TypeScript](https://img.shields.io/badge/TypeScript-5.6-blue)

**一个集成了情感识别、语音对话、VRM 虚拟人、LLM 大语言模型、RAG 知识库的智能化虚拟人对话系统**

[特性](#特性) • [快速开始](#快速开始) • [文档](#文档) • [架构](#架构) • [演示](#演示)

</div>

---

## 🌟 特性

### 🎭 多模态交互
- **语音输入**: 支持实时流式语音识别（Streaming ASR）
- **文字输入**: 传统文字聊天界面
- **情感识别**: 通过视觉模型分析用户情感状态
- **语音输出**: 带有情感色彩的 TTS 语音合成
- **表情输出**: 基于音频的实时面部表情生成（FDM）

### 🤖 VRM 虚拟人
- 支持多种 VRM 模型加载
- 实时面部表情驱动（58 个 blendshape 参数）
- 待机动画系统
- 3D 沉浸式交互界面

### 🧠 LLM 对话引擎
- 支持多种大语言模型（MiniMax-M2.7、MiniMax-M2.5 等）
- 流式对话输出
- 对话历史管理
- RAG 知识库增强

### 📚 RAG 知识库
- 支持 Markdown 格式知识库
- 语义检索增强
- 心理学专业知识库
- 动态文件管理（上传、删除、重建索引）

## 🏗️ 架构

```
┌─────────────────────────────────────────────────────────┐
│                    前端 (React + TypeScript)              │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────┐  │
│  │  ChatInput  │  │ VoiceInput  │  │ EmotiChatViewer │  │
│  └─────────────┘  └─────────────┘  └─────────────────┘  │
└─────────────────────────────────────────────────────────┘
                          ↕ HTTP/WebSocket
┌─────────────────────────────────────────────────────────┐
│              后端 (Python HTTP Server)                    │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────┐  │
│  │ LLMHandler  │  │ TTSHandler  │  │  VisionHandler  │  │
│  └─────────────┘  └─────────────┘  └─────────────────┘  │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────┐  │
│  │ ASRHandler  │  │ FDMHandler  │  │  RAGHandler     │  │
│  └─────────────┘  └─────────────┘  └─────────────────┘  │
└─────────────────────────────────────────────────────────┘
                          ↕
┌─────────────────────────────────────────────────────────┐
│                    模型层                                │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────┐  │
│  │ Whisper     │  │  LAM        │  │  MiniMax API    │  │
│  │ (ASR 模型)   │  │ (表情生成)  │  │  (LLM/TTS)      │  │
│  └─────────────┘  └─────────────┘  └─────────────────┘  │
└─────────────────────────────────────────────────────────┘
```

## 🚀 快速开始

### 环境要求

- **Python**: 3.10+
- **Node.js**: 18+
- **内存**: 8GB+
- **GPU**: 推荐（用于加速 ASR 和 FDM 推理）
- **包管理器**: npm 或 pnpm（前端）、pip（后端）

### 📦 完整安装步骤

#### 步骤 1: 克隆项目

```bash
git clone <repository-url>
cd EmotiMate
```

#### 步骤 2: 安装 AI 模型文件（重要！）

**⚠️ 注意**: 由于模型文件较大，不包含在 Git 仓库中，需要手动复制。

**需要的模型文件**:
1. **Whisper ASR 模型** (语音识别)
2. **LAM Audio2Expression 模型** (面部表情生成)
3. **wav2vec2 模型** (音频特征提取)

**复制方法**:

```bash
# 1. 复制 Whisper ASR 模型 (large-v3)
# 源位置：项目包/可执行的语音识别模型工程文件/ASR/models/large-v3/
# 目标位置：python_server/models/ASR/models/large-v3/

# Windows 示例（复制整个文件夹）：
# 从：T2600831-这里是 zviolin 的兵-【A22】基于 AI 大语言模型的情感陪护虚拟数字人系统【江苏大学】-项目文件包\
#     T2600831-这里是 zviolin 的兵-【A22】基于 AI 大语言模型的情感陪护虚拟数字人系统【江苏大学】-企业材料\
#     T2600831-这里是 zviolin 的兵-【A22】基于 AI 大语言模型的情感陪护虚拟数字人系统【江苏大学】-可执行的语音识别模型工程文件\
#     ASR\models\large-v3\
# 到：EmotiMate\python_server\models\ASR\models\large-v3\

# 2. 复制 LAM Audio2Expression 模型
# 源位置：项目包/LAM_Audio2Expression/pretrained_models/lam_audio2exp_flow/
# 目标位置：python_server/models/FDM/LAM_Audio2Expression-main/pretrained_models/lam_audio2exp_flow/

# Windows 示例：
# 从：T2600831-这里是 zviolin 的兵-【A22】基于 AI 大语言模型的情感陪护虚拟数字人系统【江苏大学】-项目文件包\
#     T2600831-这里是 zviolin 的兵-【A22】基于 AI 大语言模型的情感陪护虚拟数字人系统【江苏大学】-企业材料\
#     LAM_Audio2Expression\pretrained_models\lam_audio2exp_flow\
# 到：EmotiMate\python_server\models\FDM\LAM_Audio2Expression-main\pretrained_models\lam_audio2exp_flow\

# 3. 复制 wav2vec2 模型
# 源位置：项目包/LAM_Audio2Expression/pretrained_models/wav2vec2/
# 目标位置：python_server/models/FDM/LAM_Audio2Expression-main/pretrained_models/wav2vec2/

# Windows 示例：
# 从：T2600831-这里是 zviolin 的兵-【A22】基于 AI 大语言模型的情感陪护虚拟数字人系统【江苏大学】-项目文件包\
#     T2600831-这里是 zviolin 的兵-【A22】基于 AI 大语言模型的情感陪护虚拟数字人系统【江苏大学】-企业材料\
#     LAM_Audio2Expression\pretrained_models\wav2vec2\
# 到：EmotiMate\python_server\models\FDM\LAM_Audio2Expression-main\pretrained_models\wav2vec2\
```

**📁 模型文件结构验证**:

复制完成后，请确认以下目录结构存在：

```
python_server/
├── models/
│   ├── ASR/
│   │   └── models/
│   │       └── large-v3/
│   │           ├── config.json
│   │           ├── model.bin
│   │           ├── preprocessor_config.json
│   │           ├── tokenizer.json
│   │           └── vocabulary.json
│   │
│   └── FDM/
│       └── LAM_Audio2Expression-main/
│           └── pretrained_models/
│               ├── lam_audio2exp_flow/    # ← 必须存在
│               │   ├── config.pkl
│               │   ├── gts_flow.pt
│               │   └── ...
│               └── wav2vec2/              # ← 必须存在
│                   ├── config.json
│                   ├── pytorch_model.bin
│                   └── ...
```

**💡 提示**: 
- 模型文件总大小约 2-3GB，复制需要一定时间
- 确保复制完整，不要遗漏任何文件
- 如果不确定是否复制成功，可以检查目标目录的文件数量和大小

#### 步骤 3: 安装后端依赖

```bash
cd python_server
pip install -r requirements.txt
```

如果使用国内镜像加速：
```bash
cd python_server
pip install -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple
```

#### 步骤 4: 安装前端依赖

**方法一：使用 npm**

```bash
cd EmotiMate
npm install
```

如果使用国内镜像加速：
```bash
cd EmotiMate
npm config set registry https://registry.npmmirror.com
npm install
```

**方法二：使用 pnpm（推荐）**

pnpm 更快、更节省磁盘空间：

```bash
# 如果未安装 pnpm，先安装
npm install -g pnpm

# 使用 pnpm 安装依赖
cd EmotiMate
pnpm install
```

如果使用国内镜像加速：
```bash
cd EmotiMate
pnpm install --registry https://registry.npmmirror.com
```

**npm vs pnpm 对比**:

| 特性 | npm | pnpm |
|------|-----|------|
| 安装速度 | 较慢 | ⚡ 快 2-3 倍 |
| 磁盘空间 | 占用较多 | 💾 节省 50%+ |
| 兼容性 | 最好 | 很好 |
| 推荐度 | ⭐⭐⭐ | ⭐⭐⭐⭐⭐ |

**安装问题排查**:

如果安装失败，尝试：
```bash
# 清除缓存
npm cache clean --force
# 或
pnpm store prune

# 删除 node_modules 和锁文件
rm -rf node_modules package-lock.json
# 或 Windows
rmdir /s /q node_modules
del package-lock.json

# 重新安装
npm install
# 或
pnpm install
```

#### 步骤 5: 配置后端

编辑 `python_server/config/` 目录下的配置文件：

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

**💡 提示**: 建议使用环境变量管理 API Key，更安全：

创建 `.env` 文件（不要提交到 Git）：
```bash
# LLM API Key
MINIMAX_API_KEY=sk-cp-xxx

# Azure TTS
AZURE_TTS_KEY=xxx
AZURE_TTS_REGION=eastasia
```

#### 步骤 6: 启动后端服务

```bash
cd python_server
python app.py
```

后端将运行在：`http://127.0.0.1:8081`

**验证后端启动成功**:
- 看到日志：`服务器已启动在 http://0.0.0.0:8081`
- 访问：`http://127.0.0.1:8081/api/health` 应返回健康状态

#### 步骤 7: 启动前端开发服务器

```bash
# 使用 npm
cd EmotiMate
npm run dev

# 或使用 pnpm
cd EmotiMate
pnpm dev
```

前端将运行在：`http://localhost:5173`

**验证前端启动成功**:
- 看到日志：`Local: http://localhost:5173/`
- 浏览器自动打开或手动访问

#### 步骤 8: 访问应用

打开浏览器访问：`http://localhost:5173`

**测试功能**:
1. ✅ 文字对话 - 发送消息看是否有回复
2. ✅ VRM 模型显示 - 确认 3D 虚拟人正常显示
3. ✅ 语音输入 - 点击麦克风按钮测试录音
4. ✅ 设置页面 - 检查配置是否正确加载

## 📖 文档

### 核心文档

- **[项目概述](docs/01_项目概述.md)** - 项目介绍和技术栈说明
- **[API 文档](docs/02_API 文档.md)** - 完整的 API 参考文档
- **[核心业务流程](docs/03_核心业务流程.md)** - 详细业务流程说明
- **[LLM 集成](docs/04_LLM 集成.md)** - LLM 配置和使用指南
- **[语音处理](docs/05_语音处理.md)** - ASR、TTS、FDM 详解
- **[VRM 模型](docs/06_VRM 模型.md)** - VRM 模型和动画系统

### 子项目文档

- **[前端 README](EmotiMate/README.md)** - 前端项目详细说明
- **[后端 README](python_server/README.md)** - 后端项目详细说明

## 🛠️ 技术栈

### 前端技术栈

| 技术 | 版本 | 用途 |
|------|------|------|
| React | 19.0.0 | UI 框架 |
| TypeScript | 5.6.0 | 类型系统 |
| Vite | 6.0.0 | 构建工具 |
| Three.js | 0.183.2 | 3D 渲染 |
| @pixiv/three-vrm | 3.5.2 | VRM 模型加载 |
| Zustand | 5.0.0 | 状态管理 |
| Framer Motion | 12.38.0 | 动画效果 |
| NextUI | 2.6.11 | UI 组件库 |

### 后端技术栈

| 技术 | 用途 |
|------|------|
| Python 3.10+ | 编程语言 |
| HTTP Server | Web 服务器 |
| Whisper large-v3 | 语音识别 |
| LAM Audio2Expression | 表情生成 |
| Azure TTS | 语音合成 |
| MiniMax API | LLM 对话 |
| NumPy | 数值计算 |
| Librosa | 音频处理 |

## 📁 项目结构

```
EmotiMate/
├── EmotiMate/              # 前端项目
│   ├── src/
│   │   ├── components/     # UI 组件
│   │   ├── features/       # 功能模块
│   │   ├── hooks/          # 自定义 Hooks
│   │   └── utils/          # 工具函数
│   ├── public/             # 静态资源
│   └── package.json        # 依赖配置
│
├── python_server/          # 后端服务
│   ├── core/               # 核心模块
│   │   ├── clients/        # API 客户端
│   │   ├── config/         # 配置管理
│   │   └── utils/          # 工具函数
│   ├── handlers/           # API 处理器
│   ├── models/             # AI 模型文件
│   ├── assets/             # 资源文件
│   ├── config/             # 配置文件
│   └── app.py              # 主服务器
│
└── docs/                   # 文档目录
    ├── 01_项目概述.md
    ├── 02_API 文档.md
    ├── 03_核心业务流程.md
    └── ...
```

## 🎯 核心功能

### 1. 文字对话

用户通过文字与虚拟人进行对话，系统支持：
- 流式响应显示
- 对话历史管理
- 多会话切换
- RAG 知识库增强

### 2. 语音对话

用户通过语音与虚拟人交互：
- 实时语音识别
- 流式转录显示
- 情感化语音回复
- 面部表情同步

### 3. 虚拟人显示

3D VRM 虚拟人实时渲染：
- 模型加载和切换
- 面部表情驱动
- 视线追踪
- 待机动画

### 4. 设置管理

灵活的配置管理：
- LLM 模型切换
- TTS 语音配置
- VRM 模型选择
- RAG 知识库管理

## 🔧 配置说明

### 环境变量（推荐）

创建 `.env` 文件：

```bash
# LLM API Key
MINIMAX_API_KEY=sk-xxx

# Azure TTS
AZURE_TTS_KEY=xxx
AZURE_TTS_REGION=eastasia

# 服务器配置
SERVER_PORT=8081
SERVER_HOST=0.0.0.0
```

### 配置文件

所有配置文件位于 `python_server/config/` 目录：

- `server_config.json` - 服务器配置
- `llm_config.json` - LLM 配置
- `tts_config.json` - TTS 配置
- `vision_config.json` - 视觉配置
- `rag_config.json` - RAG 配置

## 🐳 Docker 部署

### 环境要求

- **Docker**: 20.10+
- **Docker Compose**: 2.0+
- **NVIDIA GPU**: 支持 CUDA 的显卡（可选，用于加速推理）
- **NVIDIA Container Toolkit**: GPU 支持必需

### 📦 硬件配置说明

#### 作者配置（RTX 5060）

```yaml
# GPU: NVIDIA RTX 5060 (Blackwell 架构)
# CUDA 版本：12.4+
# PyTorch: Nightly cu129 版本
# 显存：8GB GDDR7
```

**特殊配置说明**:
- RTX 5060 使用最新的 Blackwell 架构
- 需要 CUDA 12.9+ 支持
- PyTorch 需要使用 Nightly 版本（截至 2024 年 1 月，稳定版尚未完全支持）
- 安装命令：`pip install --pre torch torchvision torchaudio --index-url https://download.pytorch.org/whl/nightly/cu129`

#### 其他 GPU 配置推荐

**NVIDIA RTX 30/40 系列**:
```yaml
# RTX 3060/3070/3080/3090 (Ampere)
# RTX 4060/4070/4080/4090 (Ada Lovelace)
CUDA: 11.8 或 12.1+
PyTorch: 稳定版
pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu118
```

**NVIDIA GTX 10/16 系列**:
```yaml
# GTX 1060/1070/1080 (Pascal)
# GTX 1650/1660 (Turing)
CUDA: 11.8
PyTorch: 稳定版
pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu118
```

**AMD GPU**:
```yaml
# RX 5000/6000/7000 系列
ROCm: 5.6+
PyTorch: ROCm 版本
pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/rocm5.6
```

**无 GPU（CPU 模式）**:
```yaml
# 仅使用 CPU
# 推理速度较慢，不推荐用于生产环境
pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cpu
```

### 🔧 PyTorch 版本选择指南

#### 1. 根据你的 GPU 选择

| GPU 架构 | 代表型号 | CUDA 版本 | PyTorch 源 | 推荐度 |
|---------|---------|----------|-----------|--------|
| **Blackwell** | RTX 50xx | cu129 (Nightly) | `--pre ... cu129` | ⭐⭐⭐⭐⭐ (最新) |
| **Ada Lovelace** | RTX 40xx | cu118/cu121 | `... cu118` | ⭐⭐⭐⭐⭐ |
| **Ampere** | RTX 30xx | cu118/cu121 | `... cu118` | ⭐⭐⭐⭐⭐ |
| **Turing** | RTX 20xx/GTX 16xx | cu118 | `... cu118` | ⭐⭐⭐⭐ |
| **Pascal** | GTX 10xx | cu118 | `... cu118` | ⭐⭐⭐ |
| **Maxwell** | GTX 9xx | cu118 | `... cu118` | ⭐⭐ |

#### 2. 安装命令参考

```bash
# RTX 5060 (Blackwell) - Nightly cu129
pip install --pre torch torchvision torchaudio --index-url https://download.pytorch.org/whl/nightly/cu129

# RTX 40/30 系列 - 稳定版 cu118
pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu118

# RTX 40/30 系列 - 稳定版 cu121
pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu121

# AMD GPU - ROCm 5.6
pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/rocm5.6

# CPU Only
pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cpu
```

#### 3. 验证 PyTorch GPU 支持

```python
import torch

# 检查 CUDA 是否可用
print(f"CUDA available: {torch.cuda.is_available()}")

# 检查 CUDA 版本
if torch.cuda.is_available():
    print(f"CUDA version: {torch.version.cuda}")
    print(f"GPU count: {torch.cuda.device_count()}")
    print(f"GPU name: {torch.cuda.get_device_name(0)}")
    print(f"GPU memory: {torch.cuda.get_device_properties(0).total_memory / 1024**3:.2f} GB")
```

### 🐳 Docker 部署方式

项目提供**分布式 Docker 构建部署**方式，将前后端分开构建，最后合并，适合后端文件大、GPU 依赖复杂的场景。

#### 📦 分布式构建部署（⭐ 推荐）

**为什么使用分布式构建**：
- 🔧 **后端文件大**：AI 模型文件体积大，单独构建避免重复传输
- 🎮 **GPU 依赖复杂**：PyTorch、CUDA 等依赖单独管理
- 🚀 **构建效率高**：前后端独立构建，可并行执行
- 📦 **镜像复用**：后端镜像可被多个前端复用

**步骤 1：构建后端镜像（GPU 支持）**

```bash
# 构建后端基础镜像（包含 PyTorch、CUDA 等）
docker build -f Dockerfile.backend -t emotimate-backend:latest .
```

**步骤 2：构建前端镜像**

```bash
# 构建前端镜像（包含 Nginx 和构建产物）
docker build -f Dockerfile.frontend -t emotimate-frontend:latest .
```

**步骤 3：构建统一运行镜像**

```bash
# 基于后端和前端镜像，构建最终运行镜像
docker build -f Dockerfile -t emotimate:latest .
```

**步骤 4：运行容器**

```bash
# GPU 模式（推荐）
docker run -d \
  --gpus all \
  -p 80:80 \
  -p 8081:8081 \
  -v $(pwd)/python_server/assets/VRM:/app/core/assets/VRM \
  -v $(pwd)/python_server/output:/app/output \
  -v $(pwd)/python_server/config:/app/config \
  -e CUDA_VISIBLE_DEVICES=0 \
  --name emotimate \
  emotimate:latest

# CPU 模式（不推荐，仅测试）
docker run -d \
  -p 80:80 \
  -p 8081:8081 \
  -v $(pwd)/python_server/assets/VRM:/app/core/assets/VRM \
  -v $(pwd)/python_server/output:/app/output \
  -v $(pwd)/python_server/config:/app/config \
  --name emotimate-cpu \
  emotimate:latest
```

**访问地址**：
- 前端：`http://localhost:80`
- 后端 API：`http://localhost:8081`

#### 🏗️ Dockerfile 架构说明

**Dockerfile.backend**（后端基础镜像）：
```dockerfile
FROM nvidia/cuda:12.4.0-runtime-ubuntu22.04
# 安装 Python、PyTorch Nightly (cu129)
# 安装后端依赖
# 复制后端代码
# 暴露 8081 端口
```

**Dockerfile.frontend**（前端构建镜像）：
```dockerfile
FROM node:18-alpine
# 安装依赖
# 构建前端（Vite build）
# 使用 Nginx 托管静态文件
# 暴露 80 端口
```

**Dockerfile**（统一运行镜像）：
```dockerfile
FROM emotimate-backend:latest AS backend
# 复用后端镜像（已包含 PyTorch、CUDA）

# 安装 Nginx
RUN apt-get install -y nginx

# 复制前端构建产物
COPY --from=emotimate-frontend:latest /usr/share/nginx/html /usr/share/nginx/html

# 复制 Nginx 配置
COPY EmotiMate/nginx.conf /etc/nginx/conf.d/default.conf

# 暴露端口
EXPOSE 80 8081

# 启动命令
CMD service nginx start && python -u /app/app.py
```

#### ⚠️ GPU 配置特殊说明

**RTX 5060 用户注意**：
- 后端镜像已预装 PyTorch Nightly (cu129)
- 运行容器时必须添加 `--gpus all` 参数
- 确保宿主机已安装 NVIDIA Container Toolkit

**验证 GPU 支持**：
```bash
# 检查容器内 GPU 是否可用
docker exec -it emotimate nvidia-smi

# 检查 PyTorch GPU 支持
docker exec -it emotimate python -c "import torch; print(f'CUDA: {torch.cuda.is_available()}')"
```

**其他 GPU 用户**：
- RTX 40/30 系列：修改 `Dockerfile.backend` 中的 PyTorch 版本为 cu118
- AMD GPU：使用 ROCm 基础镜像
- CPU 用户：不建议使用 Docker，性能较差

### ⚙️ Dockerfile 配置详解

#### Dockerfile.backend (GPU 版本)

```dockerfile
# 基础镜像：NVIDIA CUDA 12.4
FROM docker.m.daocloud.io/nvidia/cuda:12.4.0-runtime-ubuntu22.04

# 环境变量
ENV DEBIAN_FRONTEND=noninteractive
ENV PYTHONUNBUFFERED=1
ENV CUDA_VISIBLE_DEVICES=0

# 系统代理配置（可选，用于加速下载）
ENV HTTP_PROXY="${HTTP_PROXY:-}"
ENV HTTPS_PROXY="${HTTPS_PROXY:-}"
ENV http_proxy="${http_proxy:-}"
ENV https_proxy="${https_proxy:-}"

# 安装系统依赖（使用清华镜像源）
RUN sed -i 's|http://archive.ubuntu.com|https://mirrors.tuna.tsinghua.edu.cn/ubuntu|g' /etc/apt/sources.list && \
    apt-get update && apt-get install -y --fix-missing \
    wget curl git build-essential \
    libgl1-mesa-glx libglib2.0-0 \
    libsm6 libxext6 libxrender-dev \
    libgomp1 portaudio19-dev \
    python3.10 python3-pip \
    && rm -rf /var/lib/apt/lists/* \
    && ln -sf /usr/bin/python3.10 /usr/bin/python

WORKDIR /app

# 安装 PyTorch（根据你的 GPU 选择版本）
# RTX 5060: Nightly cu129
RUN pip install --no-cache-dir --pre torch torchvision torchaudio --index-url https://download.pytorch.org/whl/nightly/cu129

# 安装其他依赖
COPY python_server/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

# 复制应用代码
COPY python_server/ /app/

# 创建必要目录
RUN mkdir -p /app/output /app/core/assets/VRM

EXPOSE 8081

# 启动命令
CMD ["python", "-u", "app.py"]
```

#### 不同 GPU 的 Dockerfile 修改

**RTX 5060 (Blackwell)**:
```dockerfile
# 使用 CUDA 12.9 Nightly
RUN pip install --no-cache-dir --pre torch torchvision torchaudio --index-url https://download.pytorch.org/whl/nightly/cu129
```

**RTX 40/30 系列**:
```dockerfile
# 使用 CUDA 11.8 稳定版
RUN pip install --no-cache-dir torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu118
```

**AMD GPU**:
```dockerfile
# 使用 ROCm 基础镜像
FROM rocm/pytorch:rocm5.6_ubuntu22.04
# 其他配置类似
```

**CPU Only**:
```dockerfile
# 使用 CPU 版本
FROM python:3.10-slim
RUN pip install --no-cache-dir torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cpu
```

### 🔍 故障排查

#### 检查 GPU 是否被识别

```bash
# 在宿主机
nvidia-smi

# 在 Docker 容器内
docker exec -it EmotiMate-backend nvidia-smi
```

#### 检查 PyTorch GPU 支持

```bash
# 进入容器
docker exec -it EmotiMate-backend bash

# 运行 Python 检查
python -c "import torch; print(f'CUDA: {torch.cuda.is_available()}'); print(f'GPU: {torch.cuda.get_device_name(0) if torch.cuda.is_available() else \"None\"}')"
```

#### 常见问题

**Q: Docker 无法使用 GPU？**

A: 确保安装了 NVIDIA Container Toolkit：
```bash
# Ubuntu/Debian
curl -fsSL https://nvidia.github.io/libnvidia-container/gpgkey | sudo gpg --dearmor -o /usr/share/keyrings/nvidia-container-toolkit.gpg
curl -s -L https://nvidia.github.io/libnvidia-container/stable/deb/nvidia-container-toolkit.list | sudo tee /etc/apt/sources.list.d/nvidia-container-toolkit.list
sudo apt-get update
sudo apt-get install -y nvidia-container-toolkit
sudo systemctl restart docker
```

**Q: PyTorch Nightly 版本安装失败？**

A: 尝试使用稳定版或检查网络：
```bash
# 使用国内镜像
pip install --pre torch torchvision torchaudio --index-url https://pypi.tuna.tsinghua.edu.cn/simple
```

**Q: Docker 容器启动失败？**

A: 查看日志：
```bash
docker-compose logs backend
docker logs EmotiMate-backend
```

### 📊 性能对比

| 部署方式 | GPU 利用率 | 推理速度 | 内存占用 | 推荐度 |
|---------|-----------|---------|---------|--------|
| **Docker GPU** | 95%+ | ⚡⚡⚡ | 中等 | ⭐⭐⭐⭐⭐ |
| **原生 GPU** | 95%+ | ⚡⚡⚡ | 中等 | ⭐⭐⭐⭐⭐ |
| **Docker CPU** | N/A | 🐌 | 低 | ⭐⭐ |
| **原生 CPU** | N/A | 🐌 | 低 | ⭐⭐ |

**RTX 5060 性能参考**:
- ASR 识别：~2-3 秒/分钟音频
- FDM 表情：~30 FPS 实时生成
- LLM 响应：~500ms 首字

---

## 📊 API 端点

### 主要端点

| 端点 | 方法 | 说明 |
|------|------|------|
| `/api/chat/stream` | POST | 流式对话 |
| `/api/chat/sessions` | GET/POST | 会话管理 |
| `/api/llm/configs` | GET | LLM 配置 |
| `/api/tts/synthesize` | POST | TTS 合成 |
| `/api/asr/transcribe` | POST | 语音识别 |
| `/api/fdm/audio2expression` | POST | 表情生成 |
| `/api/rag/retrieve` | POST | 知识检索 |
| `/api/vrm/list` | GET | VRM 模型列表 |

完整 API 文档请参考：[API 文档](docs/02_API 文档.md)

## 🧪 测试

### 后端测试

```bash
cd python_server
python -m pytest tests/
```

### 前端测试

```bash
cd EmotiMate
npm test
```

## 🤝 贡献

欢迎贡献代码、报告问题或提出建议！

1. Fork 本仓库
2. 创建特性分支 (`git checkout -b feature/AmazingFeature`)
3. 提交更改 (`git commit -m 'Add some AmazingFeature'`)
4. 推送到分支 (`git push origin feature/AmazingFeature`)
5. 开启 Pull Request

## 📝 开发规范

### 代码风格

- 使用 4 空格缩进
- 函数名使用 snake_case（Python）/ camelCase（JavaScript）
- 类名使用 PascalCase
- 常量使用 UPPER_SNAKE_CASE

### 提交规范

```
feat: 新功能
fix: 修复 bug
docs: 文档更新
style: 代码格式调整
refactor: 重构代码
test: 测试相关
chore: 构建/工具链相关
```

## ❓ 常见问题

### 🔧 安装相关问题

#### Q1: 模型文件应该放在哪里？

**A**: 三个模型文件的正确位置：

```
python_server/
├── models/
│   ├── ASR/models/large-v3/           # Whisper 语音识别模型
│   └── FDM/LAM_Audio2Expression-main/
│       └── pretrained_models/
│           ├── lam_audio2exp_flow/    # LAM 表情生成模型
│           └── wav2vec2/              # wav2vec2 音频特征提取
```

#### Q2: 如何确认模型文件复制成功？

**A**: 检查以下文件是否存在：

```bash
# Whisper ASR 模型检查
ls python_server/models/ASR/models/large-v3/model.bin

# LAM 模型检查
ls python_server/models/FDM/LAM_Audio2Expression-main/pretrained_models/lam_audio2exp_flow/gts_flow.pt

# wav2vec2 模型检查
ls python_server/models/FDM/LAM_Audio2Expression-main/pretrained_models/wav2vec2/pytorch_model.bin
```

如果文件都存在，说明复制成功。

#### Q3: npm install 或 pnpm install 失败怎么办？

**A**: 尝试以下方法：

```bash
# 1. 清除缓存
npm cache clean --force
# 或
pnpm store prune

# 2. 删除 node_modules 和锁文件
rm -rf node_modules package-lock.json
# Windows:
rmdir /s /q node_modules
del package-lock.json

# 3. 使用国内镜像
npm config set registry https://registry.npmmirror.com
# 或
pnpm install --registry https://registry.npmmirror.com

# 4. 重新安装
npm install
# 或
pnpm install
```

#### Q4: pip install 安装依赖很慢或失败？

**A**: 使用国内镜像加速：

```bash
# 清华镜像源
pip install -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple

# 阿里镜像源
pip install -r requirements.txt -i https://mirrors.aliyun.com/pypi/simple/
```

### 🚀 运行相关问题

#### Q5: 后端启动失败，提示端口被占用？

**A**: 修改端口或关闭占用程序：

```bash
# 方法 1: 修改配置文件 server_config.json
{
  "port": 8082  # 改为其他端口
}

# 方法 2: Windows 查看占用端口的进程
netstat -ano | findstr :8081
taskkill /F /PID <进程 ID>
```

#### Q6: 前端启动后页面空白或报错？

**A**: 检查以下几点：
1. 确认后端服务已启动
2. 打开浏览器开发者工具查看错误信息
3. 清除浏览器缓存
4. 检查 `package.json` 中的依赖是否完整安装

#### Q7: VRM 模型加载失败？

**A**: 检查：
1. VRM 文件路径是否正确
2. 后端服务是否启动（`http://127.0.0.1:8081`）
3. 浏览器控制台是否有 CORS 错误
4. Three.js 和 @pixiv/three-vrm 版本是否兼容

#### Q8: 语音识别不工作？

**A**: 确保：
1. 浏览器支持 Web Audio API（推荐使用 Chrome）
2. 已授予麦克风权限
3. 后端 ASR 服务正常运行
4. 模型文件已正确复制到 `python_server/models/ASR/models/large-v3/`

#### Q9: TTS 语音合成失败？

**A**: 检查：
1. Azure TTS API Key 是否正确
2. 网络连接是否正常
3. 查看后端日志中的详细错误信息

#### Q10: LLM 响应很慢或超时？

**A**: 可以尝试：
1. 切换到更快的模型（如 MiniMax-M2.5）
2. 减小 `max_tokens` 参数
3. 检查网络连接
4. 确认 API Key 余额充足

### 📦 部署相关问题

#### Q11: 如何使用 Docker 部署？

**A**: 参考 [Docker 部署](#-docker-部署) 章节，或使用 Docker Compose：

```bash
docker-compose up -d
```

#### Q12: 生产环境如何配置？

**A**: 生产环境需要注意：
1. 使用反向代理（Nginx）
2. 配置 HTTPS 证书
3. 设置环境变量管理敏感信息
4. 配置日志轮转
5. 启用防火墙和安全组

### 💡 其他问题

#### Q13: 如何查看日志？

**A**: 
- **后端日志**: 在终端查看，或查看 `python_server/logs/` 目录
- **前端日志**: 打开浏览器开发者工具（F12）查看 Console

#### Q14: 如何重置配置？

**A**: 删除或重命名配置文件，重启服务会自动生成默认配置：

```bash
# 备份配置
mv python_server/config/llm_config.json python_server/config/llm_config.json.backup

# 重启后端
python python_server/app.py
```

#### Q15: 遇到问题在哪里寻求帮助？

**A**: 
1. 查看 [文档](#-文档) 中的相关章节
2. 查看项目的 Issues 是否有类似问题
3. 提交新的 Issue，提供详细的错误信息
4. 查看后端日志和浏览器控制台错误

---

更多问题请查看 [FAQ](docs/FAQ.md) 或提交 Issue。

## 📄 许可证

MIT License

## 🙏 致谢

感谢以下开源项目：

- [React](https://react.dev/)
- [Three.js](https://threejs.org/)
- [@pixiv/three-vrm](https://github.com/pixiv/three-vrm)
- [Whisper](https://github.com/openai/whisper)
- [LAM Audio2Expression](https://github.com/an-anthony/LAM_Audio2Expression)

## 📧 联系方式

- 项目地址：https://github.com/164321595/EmotiMate
- 问题反馈：https://github.com/164321595/EmotiMate/issues
- 邮箱：164321595@qq.com

---

<div align="center">

**EmotiMate** - 让虚拟人更有情感

Made with ❤️ by EmotiMate Team

</div>
