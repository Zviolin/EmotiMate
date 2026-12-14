# EmotiMate 部署说明

## 快速开始

```bash
# 1. 配置密钥
cp python_server/.env.example python_server/.env
# 编辑 .env，填入 QIANFAN_API_KEY

# 2. 构建并启动（六容器：mysql / redis / minio / fdm / backend / frontend）
docker compose up -d --build

# 3. 查看状态
docker compose ps
curl http://localhost:8082/api/health
```

- 打开 **http://localhost:8082** 使用前端（frontend nginx 是唯一对外入口，反代 `/api` `/output` `/vrm` `/assets` 到 backend）
- 后端直连：http://localhost:8081/docs （接口文档）

---

## 容器编排（六容器）

参考 dafu 的六容器方案（mysql / redis / minio / 模型微服务 / backend / frontend）：

| 容器 | 镜像 | 端口 | 职责 |
|--|--|--|--|
| `emotimate-mysql` | mysql:8.0 | 仅内网 3306 | 会话持久化（`sessions` 表，整行 JSON + 摘要列） |
| `emotimate-redis` | redis:7-alpine | 仅内网 6379 | 会话写穿缓存（`emotimate:session:{id}`、`emotimate:index`） |
| `emotimate-minio` | minio/minio:latest | 仅内网 9000 / 控制台 9001 | 对象存储：TTS 音频、FDM 表情 JSON |
| `emotimate-fdm` | emotimate-backend:2.0.0（同镜像，不同命令） | 仅内网 8000 | LAM 音频→58 维表情推理微服务 |
| `emotimate-backend` | emotimate-backend:2.0.0 | 8081 | FastAPI 主体（对话 / TTS / ASR / Vision / RAG / 会话） |
| `emotimate-frontend` | emotimate-frontend:2.0.0 | **8082→80** | Vite 构建产物 + nginx 反代（对外唯一入口） |

后端启动时按环境变量自动选择实现（见 `docker-compose.yml` 的 `backend.environment`）：

- `SESSION_BACKEND=mysql` + `MYSQL_*` → `MySQLSessionStore`；不配置时退回本地文件存储（本地开发默认）
- `REDIS_URL` → Redis 会话缓存；不可用时自动降级，不影响功能
- `MINIO_ENDPOINT` → 生成文件同时上传 MinIO；`/output/{path}` 本地缺失时从 MinIO 回源
- `FDM_SERVICE_URL=http://fdm:8000` → FDM 走独立微服务；不配置时在进程内子进程跑 LAM

> 启动后访问 `/api/health` 的 `data.session_store` / `session_cache` / `object_storage` / `fdm_service`
> 可确认当前接线的实现。

---

## 镜像说明

| 镜像 | 基础 | 用途 |
|--|--|--|
| `emotimate-backend:2.0.0` | nvidia/cuda:12.4.0-runtime-ubuntu22.04 | FastAPI 后端 + FDM 微服务（同一镜像，两种启动命令） |
| `emotimate-frontend:2.0.0` | nginx:alpine | 静态前端 + 反向代理 |
| `mysql:8.0` / `redis:7-alpine` / `minio/minio:latest` | 官方镜像 | 基础设施 |

模型权重（ASR 2.9G + FDM 1.5G）和 VRM 资源（172M）**不打进镜像**，通过 volume 挂载（backend 与 fdm 各自挂载）。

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

默认 compose 为 `backend` 和 `fdm` 预留 NVIDIA GPU。需要宿主机安装 NVIDIA Container Toolkit。

```bash
# 想用 CUDA 版 torch 时先清掉 CPU wheel，让它走在线安装
mv .docker-cache .docker-cache.bak
docker build -f Dockerfile.backend \
  --build-arg TORCH_INDEX=https://download.pytorch.org/whl/cu124 \
  -t emotimate-backend:2.0.0 .
```

### 含视觉情感（+2GB）

`deepface` 会拉进 tensorflow，镜像体积大幅上涨。赛题注明视觉情感不强制：

```bash
docker build -f Dockerfile.backend --build-arg WITH_VISION=1 \
  -t emotimate-backend:2.0.0-vision .
```

### 无 GPU 环境运行

```bash
docker compose -f docker-compose.yml -f docker-compose.cpu.yml up -d
```

会同时去掉 backend 与 fdm 的 GPU 预留，并把模型推理降级到 CPU。

---

## 目录挂载

| 宿主机 | 容器 | 说明 |
|--|--|--|
| `python_server/models` | backend/fdm 的 `/app/models:ro` | 模型权重，只读 |
| `python_server/assets` | `/app/assets:ro` | VRM 资源，只读 |
| `python_server/output` | `/app/output` | 生成的音频/表情（工作缓存，同步上传 MinIO） |
| `python_server/config` | `/app/config` | 配置文件 |

数据卷：`mysql-data`（MySQL 数据）、`redis-data`（Redis AOF）、`minio-data`（MinIO 对象）。

基础设施口令可用环境变量覆盖（默认值仅用于本地演示，生产请改）：
`MYSQL_ROOT_PASSWORD`、`MYSQL_DATABASE`、`MINIO_ROOT_USER`、`MINIO_ROOT_PASSWORD`。

---

## 验证

```bash
# 六容器一键验证（health / 依赖 / 入口 / 基础设施接线）
bash tools/verify_docker.sh

# 健康检查（经 nginx 入口）
curl http://localhost:8082/api/health

# 流式对话
curl -N -X POST http://localhost:8082/api/chat/stream \
  -H "Content-Type: application/json" \
  -d '{"message":"你好"}'

# 前端 E2E（打 Docker 栈）
cd EmotiMate && E2E_BASE_URL=http://127.0.0.1:8082 npx playwright test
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
- `FDM/LAM_Audio2Expression-main/pretrained_models/`（`lam_audio2exp_flow` + `wav2vec2`，共 1.5G；
  权重缺失时 fdm 服务 `/health` 的 `model_available=false`、`/audio2expression` 返回 503，
  对话自动降级为纯语音）
- `FDM/LAM_Audio2Expression-main/configs/wav2vec2_config.json`

> FDM 在 CPU torch 下约 20 秒/句（首次请求含模型加载）。
> 使用 GPU 版 torch（见「GPU 版」）可显著加快。

### 显存不足 / 没有 GPU

用 `docker-compose.cpu.yml` 覆盖文件切换到 CPU 推理，或在 compose 里限制并发。

### MySQL / Redis / MinIO 连不上

backend 的 `depends_on` 已等待三者 healthy。若手动重启过某个容器，看 `docker compose logs backend` 中
`core.infra` / `core.session_mysql` 的日志；Redis 不可用时会自动降级为无缓存，不阻塞启动。

---

## 打包分发

```bash
# 导出项目镜像
docker save -o emotimate-images.tar \
  emotimate-backend:2.0.0 emotimate-frontend:2.0.0
# 基础设施镜像（目标机器无法联网拉取时一并导出）
docker save -o emotimate-infra-images.tar mysql:8.0 redis:7-alpine minio/minio:latest

# 目标机器导入
docker load -i emotimate-images.tar
docker load -i emotimate-infra-images.tar
docker compose up -d
```

打包前务必跑密钥扫描：

```bash
python tools/scan_secrets.py .
```
