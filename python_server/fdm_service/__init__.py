"""FDM 模型微服务（独立容器，Docker 栈中的 fdm）。

与 backend 共用同一个镜像（emotimate-backend），只是启动命令不同：
    python -m uvicorn fdm_service.main:app --host 0.0.0.0 --port 8000

后端通过 FDM_SERVICE_URL=http://fdm:8000 调用：
    GET  /health              -> {"status": "ok", "model_available": bool}
    POST /audio2expression    -> multipart: audio=<音频文件>，返回 LAM 推理 JSON
"""
