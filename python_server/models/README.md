# 模型权重目录

本目录**只放模型权重**，不放代码。代码在 `core/`、`ml/`。

## 内容

```
models/
├── ASR/
│   └── models/large-v3/          # Faster-Whisper 模型（2.9 GB）
└── FDM/
    └── LAM_Audio2Expression-main/
        └── pretrained_models/    # LAM 面部驱动权重（1.5 GB）
```

## 为什么不在镜像里

权重共 4.4 GB，打进镜像会让镜像体积翻倍且无法增量更新。
`docker-compose.yml` 通过 volume 挂载：

```yaml
volumes:
  - ./python_server/models:/app/models:ro
```

## 缺失时的行为

| 模块 | 缺权重时 |
|--|--|
| ASR | `/api/asr/health` 返回 `model_loaded: false`，转写接口返回 503 |
| FDM | `/api/fdm/health` 返回 `model_available: false`，推理返回 503 |
| TTS | 不受影响（走 Edge TTS 云端） |
| Vision | 不受影响（DeepFace 首次调用时自动下载） |
| 对话 | 不受影响（走千帆云端） |

## 获取权重

赛题材料包里有下载地址，或从原项目仓库获取：

- Faster-Whisper large-v3：`Systran/faster-whisper-large-v3`
- LAM Audio2Expression：阿里达摩院 DAMO XR Lab

放置后确认路径：

```bash
ls models/ASR/models/large-v3/model.bin
ls models/FDM/LAM_Audio2Expression-main/pretrained_models/lam_audio2exp_flow
```
