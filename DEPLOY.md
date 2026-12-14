# EmotiMate 部署说明

## 快速开始

```bash
# 1. 配置密钥
cp python_server/.env.example python_server/.env
# 编辑 .env，填入 QIANFAN_API_KEY

# 2. 构建并启动
docker compose up -d --build

# 3. 查看状态
docker compose ps
curl http://localhost:8081/api/health
```

打开 http://localhost 使用前端，http://localhost:8081/docs 查看接口文档。

---

## 镜像说明

| 镜像 | 基础 | 大小 | 用途 |
|--|--|--|--|
| `emotimate-backend:2.0.0` | nvidia/cuda:12.4.0-runtime-ubuntu22.04 | ~2.5 GB | FastAPI 后端 |
| `emotimate-frontend:2.0.0` | nginx:alpine | ~80 MB | 静态前端 |

模型权重（ASR 2.9G + FDM 1.5G）和 VRM 资源（172M）**不打进镜像**，通过 volume 挂载。

---

## 构建选项

### CPU 版（推荐）

默认 CPU 版 torch（178 MB）。**首次构建前先预下载**：

```bash
python tools/fetch_torch.py     # 分段并行下载，约 5 分钟
docker compose build
```

> 为什么要预下载：PyTorch 官方源在国内不稳定，178MB 常中途断连，
> pip 会报 `THESE PACKAGES DO NOT MATCH THE HASHES`。
> `fetch_torch.py` 用 16MB 分段 + 重试，单段失败不影响整体。

### GPU 版

```bash
# 先清掉 CPU wheel，让它走在线安装
mv .docker-cache .docker-cache.bak
docker build -f Dockerfile.backend \
  --build-arg TORCH_INDEX=https://download.pytorch.org/whl/cu124 \
  -t emotimate-backend:2.0.0-gpu .
```

需要宿主机安装 NVIDIA Container Toolkit。

### 含视觉情感（+2GB）

`deepface` 会拉进 tensorflow，镜像体积从 2.9GB 涨到约 5GB。赛题注明视觉情感不强制：

```bash
docker build -f Dockerfile.backend --build-arg WITH_VISION=1 \
  -t emotimate-backend:2.0.0-vision .
```

### 无 GPU 环境运行

```bash
docker compose -f docker-compose.yml -f docker-compose.cpu.yml up -d
```

会去掉 GPU 预留并把模型推理降级到 CPU。

---

## 目录挂载

| 宿主机 | 容器 | 说明 |
|--|--|--|
| `python_server/models` | `/app/models:ro` | 模型权重，只读 |
| `python_server/assets` | `/app/assets:ro` | VRM 资源，只读 |
| `python_server/output` | `/app/output` | 生成的音频/表情 |
| `python_server/config` | `/app/config` | 会话与配置 |

---

## 验证

```bash
# 健康检查
curl http://localhost:8081/api/health

# 对话测试
curl -X POST http://localhost:8081/api/chat \
  -H "Content-Type: application/json" \
  -d '{"message":"你好"}'

# 流式测试
curl -N -X POST http://localhost:8081/api/chat/stream \
  -H "Content-Type: application/json" \
  -d '{"message":"数到3"}'
```

---

## 常见问题

### 容器启动失败，日志显示 "host not found in upstream"

nginx 配置已改为变量式 upstream + Docker 内置 DNS，不会再出现。若仍遇到，检查后端容器是否在 `emotimate-net` 网络中。

### 流式回复一次性吐出，不是逐字

检查 nginx 是否关闭了缓冲。配置里已有 `proxy_buffering off`，若改了配置需重新构建前端镜像。

### 模型加载失败

确认 `python_server/models/` 下有：
- `ASR/models/large-v3/`
- `FDM/LAM_Audio2Expression-main/pretrained_models/`

### 显存不足

用 `docker-compose.cpu.yml` 覆盖文件切换到 CPU 推理，或在 compose 里限制并发。

---

## 打包分发

```bash
# 导出镜像
docker save -o emotimate-images.tar \
  emotimate-backend:2.0.0 emotimate-frontend:2.0.0

# 目标机器导入
docker load -i emotimate-images.tar
docker compose up -d
```

打包前务必跑密钥扫描：

```bash
python tools/scan_secrets.py .
```
