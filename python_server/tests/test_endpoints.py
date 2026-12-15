"""端点完整性测试：前端调用的每个 API 路径，后端都必须存在。

这是回归测试 —— 重构时曾漏掉 /api/vrm/* 三个端点，
手写清单没发现，只有自动比对才能保证。
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from main import create_app

FRONTEND_SRC = Path(__file__).resolve().parents[2] / "EmotiMate" / "src"

# 前端源码里出现的所有 /api/ 路径（排除 import 路径 ../../api/client 这类误匹配）
PATH_RE = re.compile(r"(?<![\w.])/api/[a-zA-Z0-9/_{}$.\-]+")


def _collect_frontend_paths() -> set[str]:
    paths: set[str] = set()
    if not FRONTEND_SRC.exists():
        pytest.skip("前端源码目录不存在")
    for file in FRONTEND_SRC.rglob("*"):
        if file.suffix not in {".ts", ".tsx"} or ".test." in file.name:
            continue
        text = file.read_text(encoding="utf-8", errors="ignore")
        for match in PATH_RE.findall(text):
            # 去掉模板插值：/api/sessions/${id} -> /api/sessions
            clean = match.split("${")[0].rstrip("/")
            # 跳过明显是测试用的假路径
            if clean in {"/api/bad", "/api/missing", "/api/models"}:
                continue
            if clean:
                paths.add(clean)
    return paths


def _backend_paths() -> set[str]:
    return set(create_app().openapi()["paths"])


class TestEndpointCoverage:
    def test_every_frontend_path_exists(self):
        frontend = _collect_frontend_paths()
        backend = _backend_paths()

        missing = []
        for path in sorted(frontend):
            if path in backend:
                continue
            # 允许路径参数差异：/api/sessions vs /api/sessions/{session_id}
            if any(b.startswith(path + "/") or b.startswith(path) for b in backend):
                continue
            missing.append(path)

        assert not missing, f"前端调用了后端不存在的端点: {missing}"

    def test_vrm_endpoints_exist(self):
        """VRM 是虚拟人核心功能，单独断言。"""
        backend = _backend_paths()
        for path in ("/api/vrm/list", "/api/vrm/animations/list", "/api/vrm/upload"):
            assert path in backend, f"缺少 VRM 端点: {path}"

    def test_core_endpoints_exist(self):
        backend = _backend_paths()
        required = [
            "/api/health",
            "/api/chat",
            "/api/chat/stream",
            "/api/sessions",
            "/api/tts/synthesize",
            "/api/asr/transcribe",
            "/api/vision/analyze",
            "/api/fdm/audio2expression/upload",
            "/api/rag/retrieve",
        ]
        missing = [p for p in required if p not in backend]
        assert not missing, f"缺少核心端点: {missing}"
