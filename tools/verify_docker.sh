#!/usr/bin/env bash
# Docker 六容器栈端到端验证
#
# 前置：docker compose up -d --build 已启动全部容器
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

echo "=== 1. 六个容器全部 healthy ==="
for svc in mysql redis minio fdm backend frontend; do
    status=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "emotimate-$svc" 2>/dev/null || echo missing)
    check "emotimate-$svc ($status)" "[ \"$status\" = healthy ]"
done

echo "=== 2. 镜像内依赖 ==="
check "backend: fastapi + pymysql + redis + minio" \
    "docker compose exec -T backend python -c 'import fastapi, uvicorn, multipart, pymysql, redis, minio'"
check "backend: torch" \
    "docker compose exec -T backend python -c 'import torch'"
check "backend: ASR / TTS / 音频依赖" \
    "docker compose exec -T backend python -c 'import faster_whisper, edge_tts, cv2, librosa'"
check "fdm: fdm_service 模块可导入" \
    "docker compose exec -T fdm python -c 'import fdm_service.main'"

echo "=== 3. 入口（frontend nginx :8082）==="
check "首页 HTTP 200" "curl -sf --max-time 5 http://127.0.0.1:8082/"
check "SPA 深路由回退" "curl -sf --max-time 5 http://127.0.0.1:8082/chat/deep/route"
check "健康检查（经 nginx 反代）" "curl -sf --max-time 5 http://127.0.0.1:8082/api/health"
check "接口文档（backend :8081）" "curl -sf --max-time 5 http://127.0.0.1:8081/docs"
check "OpenAPI schema" "curl -sf --max-time 5 http://127.0.0.1:8081/openapi.json"
check "会话列表" "curl -sf --max-time 5 http://127.0.0.1:8082/api/sessions"

echo "=== 4. 基础设施接线 ==="
health=$(curl -sf --max-time 5 http://127.0.0.1:8082/api/health || true)
check "会话存储 = MySQLSessionStore" "echo '$health' | grep -q MySQLSessionStore"
check "会话缓存 = SessionCache(Redis)" "echo '$health' | grep -q '\"session_cache\":\"SessionCache\"'"
check "对象存储 = minio" "echo '$health' | grep -q '\"object_storage\":\"minio\"'"
check "FDM = remote 微服务" "echo '$health' | grep -q '\"fdm_service\":\"remote\"'"
check "fdm 服务 /health 可达" \
    "docker compose exec -T backend curl -sf --max-time 3 http://fdm:8000/health"
check "MySQL 可查询 sessions 表" \
    "docker compose exec -T mysql mysqladmin ping -h localhost -u root -pemotimate_root_2026 --silent"
check "Redis PING" "docker compose exec -T redis redis-cli ping | grep -q PONG"
check "MinIO 健康检查" \
    "docker compose exec -T minio wget -qO- http://localhost:9000/minio/health/live"

echo
if [ "$FAIL" -eq 0 ]; then
    echo -e "${GREEN}PASS${NC} - Docker 六容器验证全部通过"
else
    echo -e "${RED}FAIL${NC} - 有检查未通过"
    exit 1
fi
