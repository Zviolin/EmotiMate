#!/usr/bin/env bash
# 本地门禁：一条命令检查能否提交
#
# 用法：bash tools/verify.sh
set -euo pipefail

cd "$(dirname "$0")/.."

echo "=== 1. 后端格式 ==="
(cd python_server && python -m ruff format --check api core services clients ml fdm_service main.py)

echo "=== 2. 后端 lint ==="
(cd python_server && python -m ruff check api core services clients ml fdm_service main.py)

echo "=== 3. 后端单测 ==="
(cd python_server && python -m pytest -m "not integration" -q)

echo "=== 4. 密钥扫描 ==="
python tools/scan_secrets.py \
  python_server/api python_server/core python_server/services \
  python_server/ml python_server/clients python_server/fdm_service

echo "=== 5. 前端类型检查 ==="
(cd EmotiMate && npx tsc --noEmit)

echo "=== 6. 前端单测 ==="
(cd EmotiMate && npx vitest run)

echo "=== 7. 前端构建 ==="
(cd EmotiMate && npx vite build > /dev/null)

echo
echo "PASS - 全部检查通过"
