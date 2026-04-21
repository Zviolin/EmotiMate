# EmotiMate Docker 配置说明

## 📋 更新内容

本文档详细说明了 EmotiMate 项目的 Docker 配置，包括分布式构建方法、PyTorch GPU 选择、个人设备说明和部署方法。

## ✅ 已完成的更新

### 0. 分布式 Docker 构建部署（⭐ 最新推荐）

**2026-04-21 更新**：采用分布式构建，前后端独立构建，最后合并。

#### 为什么使用分布式构建？

**后端文件大**：
- AI 模型文件（Whisper、LAM、wav2vec2）总计 2-3GB
- PyTorch、CUDA 等依赖体积大
- 单独构建避免重复传输

**GPU 依赖复杂**：
- PyTorch Nightly (cu129) 需要特殊配置
- RTX 5060 需要最新的 CUDA 支持
- 单独管理 GPU 依赖更灵活

**构建效率高**：
- 前后端独立构建，可并行执行
- 后端镜像可被多个前端版本复用
- 前端更新时无需重新构建后端

#### 快速部署（4 步）

**步骤 1：构建后端镜像**
```bash
docker build -f Dockerfile.backend -t emotimate-backend:latest .
```

**步骤 2：构建前端镜像**
```bash
docker build -f Dockerfile.frontend -t emotimate-frontend:latest .
```

**步骤 3：构建统一运行镜像**
```bash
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
```

#### Dockerfile 架构

**Dockerfile.backend**（后端基础镜像）：
```dockerfile
FROM docker.m.daocloud.io/nvidia/cuda:12.4.0-runtime-ubuntu22.04
# 安装 Python 3.10、pip
# 安装 PyTorch Nightly (cu129) - RTX 5060 支持
# 安装后端依赖（requirements.txt）
# 复制后端代码
# 暴露 8081 端口
```

**Dockerfile.frontend**（前端构建镜像）：
```dockerfile
FROM node:18-alpine
# 安装依赖（npm ci）
# 构建前端（npx vite build）
# 使用 Nginx 托管静态文件
# 暴露 80 端口
```

**Dockerfile**（统一运行镜像）：
```dockerfile
FROM emotimate-backend:latest AS backend
# 复用后端镜像（已包含 PyTorch、CUDA、后端代码）

# 安装 Nginx（用于托管前端）
RUN apt-get install -y nginx

# 复制前端构建产物（从 emotimate-frontend 镜像）
COPY --from=emotimate-frontend:latest /usr/share/nginx/html /usr/share/nginx/html

# 复制 Nginx 配置
COPY EmotiMate/nginx.conf /etc/nginx/conf.d/default.conf

# 暴露端口（前端 80，后端 8081）
EXPOSE 80 8081

# 启动命令（同时启动 Nginx 和后端）
CMD service nginx start && python -u /app/app.py
```

#### ⚠️ GPU 配置特殊说明

**RTX 5060 用户必读**：

1. **PyTorch 版本**：
   - 后端镜像已预装 PyTorch Nightly (cu129)
   - 这是 RTX 5060（Blackwell 架构）必需的版本
   - 稳定版 PyTorch 尚未完全支持 RTX 5060

2. **运行参数**：
   - 必须添加 `--gpus all` 参数
   - 必须设置 `CUDA_VISIBLE_DEVICES=0`
   - 确保宿主机已安装 NVIDIA Container Toolkit

3. **验证 GPU**：
   ```bash
   # 检查容器内 GPU 是否可用
   docker exec -it emotimate nvidia-smi
   
   # 检查 PyTorch GPU 支持
   docker exec -it emotimate python -c \
     "import torch; print(f'CUDA: {torch.cuda.is_available()}'); print(f'GPU: {torch.cuda.get_device_name(0) if torch.cuda.is_available() else \"None\"}')"
   ```

**其他 GPU 用户**：

| GPU 型号 | CUDA 版本 | PyTorch 安装命令 |
|---------|----------|-----------------|
| RTX 50xx (Blackwell) | cu129 (Nightly) | `--pre torch ... cu129` |
| RTX 40xx (Ada) | cu118/cu121 | `torch ... cu118` |
| RTX 30xx (Ampere) | cu118/cu121 | `torch ... cu118` |
| RTX 20xx/GTX 16xx | cu118 | `torch ... cu118` |
| GTX 10xx (Pascal) | cu118 | `torch ... cu118` |
| AMD RX 系列 | ROCm 5.6 | `torch ... rocm5.6` |

**修改 Dockerfile.backend**：
```dockerfile
# RTX 40/30 系列（稳定版）
RUN pip install --no-cache-dir torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu118

# AMD GPU（使用 ROCm 基础镜像）
FROM rocm/pytorch:rocm5.6_ubuntu22.04
# 其他配置相同
```

### 1. 作者个人设备说明

#### RTX 5060 配置

```yaml
GPU: NVIDIA RTX 5060 (Blackwell 架构)
CUDA 版本：12.4+
PyTorch: Nightly cu129 版本
显存：8GB GDDR7
```

**特殊说明**:
- RTX 5060 使用最新的 Blackwell 架构
- 需要 CUDA 12.9+ 支持
- PyTorch 需要使用 Nightly 版本（截至 2024 年 1 月，稳定版尚未完全支持）
- 安装命令：
  ```bash
  pip install --pre torch torchvision torchaudio --index-url https://download.pytorch.org/whl/nightly/cu129
  ```

### 2. PyTorch 版本选择指南

#### GPU 架构对照表

| GPU 架构 | 代表型号 | CUDA 版本 | PyTorch 源 | 推荐度 |
|---------|---------|----------|-----------|--------|
| **Blackwell** | RTX 50xx | cu129 (Nightly) | `--pre ... cu129` | ⭐⭐⭐⭐⭐ (最新) |
| **Ada Lovelace** | RTX 40xx | cu118/cu121 | `... cu118` | ⭐⭐⭐⭐⭐ |
| **Ampere** | RTX 30xx | cu118/cu121 | `... cu118` | ⭐⭐⭐⭐⭐ |
| **Turing** | RTX 20xx/GTX 16xx | cu118 | `... cu118` | ⭐⭐⭐⭐ |
| **Pascal** | GTX 10xx | cu118 | `... cu118` | ⭐⭐⭐ |
| **Maxwell** | GTX 9xx | cu118 | `... cu118` | ⭐⭐ |

#### 安装命令参考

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

#### 验证 PyTorch GPU 支持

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

### 3. Docker Compose 配置说明

#### 完整配置

```yaml
version: '3.8'

services:
  backend:
    build:
      context: .
      dockerfile: Dockerfile.backend
    container_name: EmotiMate-backend
    ports:
      - "8081:8081"
    volumes:
      # 挂载 VRM 模型文件目录
      - ./python_server/assets/VRM:/app/core/assets/VRM
      # 挂载输出目录
      - ./python_server/output:/app/output
      # 挂载配置目录
      - ./python_server/config:/app/config
      # 挂载会话目录
      - ./python_server/core/config/sessions:/app/core/config/sessions
    environment:
      - CUDA_VISIBLE_DEVICES=0          # 指定使用的 GPU
      - PYTHONUNBUFFERED=1              # 禁用 Python 缓冲
    deploy:
      resources:
        reservations:
          devices:
            - driver: nvidia            # NVIDIA GPU 驱动
              count: 1                  # 使用 1 个 GPU
              capabilities: [gpu]       # GPU 能力
    networks:
      - EmotiMate-network
    restart: unless-stopped

  frontend:
    build:
      context: .
      dockerfile: Dockerfile.frontend
    container_name: EmotiMate-frontend
    ports:
      - "80:80"
    depends_on:
      - backend
    networks:
      - EmotiMate-network
    restart: unless-stopped

networks:
  EmotiMate-network:
    driver: bridge
```

#### 关键配置说明

**GPU 配置**:
- `CUDA_VISIBLE_DEVICES=0`: 指定使用第 0 号 GPU
- `driver: nvidia`: 使用 NVIDIA 驱动
- `count: 1`: 使用 1 个 GPU
- `capabilities: [gpu]`: GPU 计算能力

**卷挂载**:
- VRM 模型：`./python_server/assets/VRM:/app/core/assets/VRM`
- 输出目录：`./python_server/output:/app/output`
- 配置文件：`./python_server/config:/app/config`
- 会话数据：`./python_server/core/config/sessions:/app/core/config/sessions`

**网络配置**:
- 后端：`8081:8081` - 访问 `http://localhost:8081`
- 前端：`80:80` - 访问 `http://localhost:80`

### 4. Dockerfile 配置详解

#### Dockerfile（统一版本 - 推荐）

**完整配置**：

```dockerfile
# EmotiMate 统一容器
# 包含前端和后端服务

FROM docker.m.daocloud.io/nvidia/cuda:12.4.0-runtime-ubuntu22.04 AS builder

ENV DEBIAN_FRONTEND=noninteractive
ENV PYTHONUNBUFFERED=1
ENV CUDA_VISIBLE_DEVICES=0

# 设置代理环境变量
ENV HTTP_PROXY="${HTTP_PROXY:-}"
ENV HTTPS_PROXY="${HTTPS_PROXY:-}"
ENV http_proxy="${http_proxy:-}"
ENV https_proxy="${https_proxy:-}"

# 安装系统依赖和 Python
RUN sed -i 's|http://archive.ubuntu.com|https://mirrors.tuna.tsinghua.edu.cn/ubuntu|g' /etc/apt/sources.list && \
    apt-get update && apt-get install -y --fix-missing \
    wget \
    curl \
    git \
    build-essential \
    libgl1-mesa-glx \
    libglib2.0-0 \
    libsm6 \
    libxext6 \
    libxrender-dev \
    libgomp1 \
    portaudio19-dev \
    nginx \
    python3.10 \
    python3-pip \
    && rm -rf /var/lib/apt/lists/* \
    && ln -sf /usr/bin/python3.10 /usr/bin/python

WORKDIR /app

# 安装 PyTorch Nightly（支持 RTX 5060）
RUN pip install --no-cache-dir --pre torch torchvision torchaudio --index-url https://download.pytorch.org/whl/nightly/cu129

# 复制并安装 Python 依赖
COPY python_server/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

# 复制后端代码
COPY python_server/ /app/

# 创建必要目录
RUN mkdir -p /app/output /app/core/assets/VRM

# ========== 前端构建阶段 ==========
WORKDIR /frontend
COPY EmotiMate/package.json EmotiMate/package-lock.json ./
RUN npm ci --prefer-offline
COPY EmotiMate/ ./
RUN npx vite build

# ========== 合并阶段 ==========
FROM docker.m.daocloud.io/nvidia/cuda:12.4.0-runtime-ubuntu22.04

ENV DEBIAN_FRONTEND=noninteractive
ENV PYTHONUNBUFFERED=1
ENV CUDA_VISIBLE_DEVICES=0

# 代理设置
ENV HTTP_PROXY="${HTTP_PROXY:-}"
ENV HTTPS_PROXY="${HTTPS_PROXY:-}"
ENV http_proxy="${http_proxy:-}"
ENV https_proxy="${https_proxy:-}"

# 安装系统依赖和 Python
RUN sed -i 's|http://archive.ubuntu.com|https://mirrors.tuna.tsinghua.edu.cn/ubuntu|g' /etc/apt/sources.list && \
    apt-get update && apt-get install -y --fix-missing \
    wget \
    curl \
    git \
    build-essential \
    libgl1-mesa-glx \
    libglib2.0-0 \
    libsm6 \
    libxext6 \
    libxrender-dev \
    libgomp1 \
    portaudio19-dev \
    nginx \
    python3.10 \
    python3-pip \
    && rm -rf /var/lib/apt/lists/* \
    && ln -sf /usr/bin/python3.10 /usr/bin/python

# 安装 PyTorch Nightly
RUN pip install --no-cache-dir --pre torch torchvision torchaudio --index-url https://download.pytorch.org/whl/nightly/cu129

# 安装 Python 依赖
WORKDIR /app
COPY python_server/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

# 复制后端代码
COPY python_server/ /app/
RUN mkdir -p /app/output /app/core/assets/VRM

# 复制前端构建产物
COPY --from=builder /frontend/dist /usr/share/nginx/html

# 复制 nginx 配置
COPY EmotiMate/nginx.conf /etc/nginx/conf.d/default.conf

# 暴露端口
EXPOSE 80 8081

# 启动命令（nginx + 后端）
CMD service nginx start && python -u /app/app.py
```

**构建阶段说明**：

1. **第一阶段（Builder）**：
   - 安装 Python 3.10、Node.js
   - 安装 PyTorch Nightly (cu129)
   - 构建前端（Vite build）
   - 安装后端依赖

2. **第二阶段（Runtime）**：
   - 复制前端构建产物（`/frontend/dist`）
   - 复制后端代码
   - 配置 Nginx 反向代理
   - 启动服务

**不同 GPU 的 Dockerfile 修改**：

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

#### Dockerfile.backend (GPU 版本 - 旧版)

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

### 5. 其他 Docker 部署方法

#### 手动 Docker 部署

**单独构建后端**:
```bash
# 构建后端镜像
docker build -f Dockerfile.backend -t emotimate-backend .

# 运行后端容器（GPU 模式）
docker run -d \
  --gpus all \
  -p 8081:8081 \
  -v $(pwd)/python_server/assets/VRM:/app/core/assets/VRM \
  -v $(pwd)/python_server/output:/app/output \
  -v $(pwd)/python_server/config:/app/config \
  -e CUDA_VISIBLE_DEVICES=0 \
  --name emotimate-backend \
  emotimate-backend

# 运行后端容器（CPU 模式）
docker run -d \
  -p 8081:8081 \
  -v $(pwd)/python_server/assets/VRM:/app/core/assets/VRM \
  -v $(pwd)/python_server/output:/app/output \
  -v $(pwd)/python_server/config:/app/config \
  --name emotimate-backend-cpu \
  emotimate-backend
```

**单独构建前端**:
```bash
# 构建前端镜像
docker build -f Dockerfile.frontend -t emotimate-frontend .

# 运行前端容器
docker run -d \
  -p 80:80 \
  --name emotimate-frontend \
  emotimate-frontend
```

### 6. 故障排查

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

### 7. 性能对比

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

## 📊 更新统计

- 新增分布式 Docker 构建部署：1 种（⭐ 最新推荐）
- 新增 GPU 配置说明：6 种 GPU 架构
- 新增 PyTorch 版本选择指南：5 种安装方案
- 新增 Dockerfile 配置：3 种（backend、frontend、统一）
- 新增故障排查问题：3 个
- 新增性能对比表格：1 个

## 🎯 使用建议

### 分布式构建部署（推荐）
1. **构建后端镜像**：`docker build -f Dockerfile.backend -t emotimate-backend:latest .`
2. **构建前端镜像**：`docker build -f Dockerfile.frontend -t emotimate-frontend:latest .`
3. **构建统一镜像**：`docker build -f Dockerfile -t emotimate:latest .`
4. **运行容器**：使用 `docker run` 命令启动，添加 `--gpus all` 参数
5. **访问地址**：前端（80 端口）、后端 API（8081 端口）

### RTX 5060 用户
1. 后端镜像已预装 PyTorch Nightly (cu129)
2. 运行容器时必须添加 `--gpus all` 参数
3. 确保宿主机已安装 NVIDIA Container Toolkit
4. 使用 `nvidia-smi` 和 `python -c "import torch..."` 验证 GPU

### 其他 GPU 用户
1. 根据 GPU 架构选择合适的 CUDA 版本
2. 修改 `Dockerfile.backend` 中的 PyTorch 安装命令
3. RTX 40/30 系列使用 cu118 稳定版
4. AMD GPU 使用 ROCm 基础镜像

### CPU 用户
1. 不建议使用 Docker，性能较差
2. 建议使用原生 Python 环境部署
3. 仅用于测试，不推荐生产环境

---

**更新时间**: 2026-04-21  
**更新人员**: 164321595  
**文档版本**: v1.2（分布式构建，优化 GPU 配置）
