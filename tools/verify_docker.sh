#!/usr/bin/env bash
# Docker 端到端验证
#
# 前置：docker compose 已构建镜像
# 用法：bash tools/verify_docker.sh
set -uo pipefail

cd "$(dirname "$0")/.."

RED='\033[0;31m'
GREEN='\033[0;32m'
NC='\033[0m'
FAIL=0

check() {
    local name="$1" cmd="$2"
    if eval "$cmd" > /dev/null 2>&1; then
        echo -e "${GREEN}✓${NC} $name"
    else
        echo -e "${RED}✗${NC} $name"
        FAIL=1
    fi
}

echo "=== 1. 镜像存在 ==="
check "后端镜像 emotimate-backend:2.0.0" "docker image inspect emotimate-backend:2.0.0"
check "前端镜像 emotimate-frontend:2.0.0" "docker image inspect emotimate-frontend:2.0.0"

echo "=== 2. 镜像内依赖 ==="
check "fastapi + uvicorn + multipart" \
    "docker run --rm --entrypoint python emotimate-backend:2.0.0 -c 'import fastapi, uvicorn, multipart'"
check "torch (CPU)" \
    "docker run --rm --entrypoint python emotimate-backend:2.0.0 -c 'import torch'"
check "ASR / TTS / Vision 依赖" \
    "docker run --rm --entrypoint python emotimate-backend:2.0.0 -c 'import faster_whisper, edge_tts, deepface, cv2, librosa'"

echo "=== 3. 后端容器启动 ==="
docker rm -f emotimate-verify-be > /dev/null 2>&1
docker run -d --name emotimate-verify-be \
    -p 8083:8081 \
    --env-file python_server/.env \
    -e CUDA_VISIBLE_DEVICES= \
    emotimate-backend:2.0.0 > /dev/null

for i in $(seq 1 20); do
    if curl -sf --max-time 2 http://127.0.0.1:8083/api/health > /dev/null 2>&1; then break; fi
    sleep 2
done

check "健康检查 /api/health" "curl -sf --max-time 5 http://127.0.0.1:8083/api/health"
check "接口文档 /docs" "curl -sf --max-time 5 http://127.0.0.1:8083/docs"
check "OpenAPI schema" "curl -sf --max-time 5 http://127.0.0.1:8083/openapi.json"
check "会话列表" "curl -sf --max-time 5 http://127.0.0.1:8083/api/sessions"

echo "=== 4. 前端容器 ==="
docker rm -f emotimate-verify-fe > /dev/null 2>&1
docker run -d --name emotimate-verify-fe -p 8084:80 emotimate-frontend:2.0.0 > /dev/null
sleep 4
check "首页 HTTP 200" "curl -sf --max-time 5 http://127.0.0.1:8084/"
check "SPA 深路由回退" "curl -sf --max-time 5 http://127.0.0.1:8084/chat/deep/route"

echo "=== 5. 清理 ==="
docker rm -f emotimate-verify-be emotimate-verify-fe > /dev/null 2>&1
echo "已清理测试容器"

echo
if [ "$FAIL" -eq 0 ]; then
    echo -e "${GREEN}PASS${NC} - Docker 验证全部通过"
else
    echo -e "${RED}FAIL${NC} - 有检查未通过"
    exit 1
fi
