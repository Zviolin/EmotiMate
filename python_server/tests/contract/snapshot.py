"""契约基线采集：对现有服务的所有端点拍快照。

重构前运行一次生成 baseline.json，重构后运行同一脚本对比。
用法:
    python tests/contract/snapshot.py --out baseline.json
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import requests

BASE = "http://127.0.0.1:8081"

# (method, path, body) —— 只做只读探测，不产生副作用
ENDPOINTS: list[tuple[str, str, dict | None]] = [
    ("GET", "/api/health", None),
    ("GET", "/api/stats", None),
    ("GET", "/api/vrm/models", None),
    ("GET", "/api/vrm/animations/list", None),
    ("GET", "/api/expression/list", None),
    ("GET", "/api/llm/configs", None),
    ("GET", "/api/llm/config/active", None),
    ("GET", "/api/tts/configs", None),
    ("GET", "/api/tts/config/active", None),
    ("GET", "/api/tts/emotions", None),
    ("GET", "/api/tts/voices", None),
    ("GET", "/api/vision/configs", None),
    ("GET", "/api/vision/config/active", None),
    ("GET", "/api/vision/emotions", None),
    ("GET", "/api/rag/content", None),
    ("GET", "/api/session/list", None),
    ("GET", "/api/chat/sessions", None),
    ("GET", "/api/config/server", None),
    ("GET", "/api/config/llm", None),
    ("GET", "/api/config/tts", None),
    ("GET", "/api/config/vision", None),
    ("GET", "/api/config/rag", None),
    ("GET", "/api/config/backups", None),
    ("GET", "/api/asr/health", None),
    ("GET", "/api/fdm/health", None),
    ("GET", "/api/nonexistent", None),
]


def shape(value, depth: int = 0):
    """把响应体压成类型骨架，忽略具体值。"""
    if depth > 6:
        return "..."
    if isinstance(value, dict):
        return {k: shape(v, depth + 1) for k, v in sorted(value.items())}
    if isinstance(value, list):
        return [shape(value[0], depth + 1)] if value else []
    if isinstance(value, bool):
        return "bool"
    if isinstance(value, (int, float)):
        return "number"
    if isinstance(value, str):
        return "string"
    return "null" if value is None else type(value).__name__


def probe(method: str, path: str, body: dict | None) -> dict:
    t0 = time.perf_counter()
    try:
        r = requests.request(method, BASE + path, json=body, timeout=15)
        elapsed = (time.perf_counter() - t0) * 1000
        try:
            payload = r.json()
            body_shape = shape(payload)
        except ValueError:
            payload, body_shape = r.text[:200], "text"
        return {
            "method": method,
            "path": path,
            "status": r.status_code,
            "content_type": r.headers.get("Content-Type", "").split(";")[0],
            "shape": body_shape,
            "ms": round(elapsed, 1),
        }
    except requests.RequestException as exc:
        return {
            "method": method,
            "path": path,
            "status": None,
            "error": type(exc).__name__,
            "ms": round((time.perf_counter() - t0) * 1000, 1),
        }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="baseline.json")
    args = parser.parse_args()

    results = [probe(m, p, b) for m, p, b in ENDPOINTS]

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")

    ok = sum(1 for r in results if r["status"] and r["status"] < 400)
    print(f"采集完成: {ok}/{len(results)} 个端点返回 2xx/3xx -> {out}")
    for r in results:
        mark = "OK " if r["status"] and r["status"] < 400 else "ERR"
        print(f"  {mark} {r['status']} {r['method']:6} {r['path']:34} {r['ms']:7.1f}ms")
    return 0


if __name__ == "__main__":
    sys.exit(main())
