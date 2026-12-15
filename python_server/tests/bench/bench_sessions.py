"""性能基准：新旧实现对比。

运行: python tests/bench/bench_sessions.py
"""

from __future__ import annotations

import json
import os
import statistics
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from core.sessions import SessionRepository


def timeit(fn, rounds: int = 50) -> float:
    """返回中位耗时（毫秒）。"""
    samples = []
    for _ in range(rounds):
        t = time.perf_counter()
        fn()
        samples.append((time.perf_counter() - t) * 1000)
    return statistics.median(samples)


def old_list_sessions(directory: str) -> list:
    """旧实现：每个文件一次 load_session。"""
    out = []
    for name in os.listdir(directory):
        if not name.endswith(".json"):
            continue
        with open(os.path.join(directory, name), encoding="utf-8") as f:
            data = json.load(f)
        out.append(
            {
                "session_id": data["session_id"],
                "updated_at": data.get("updated_at", ""),
                "message_count": len(data.get("messages", [])),
            }
        )
    out.sort(key=lambda x: x["updated_at"], reverse=True)
    return out


def build_sessions(n: int) -> str:
    d = tempfile.mkdtemp()
    for i in range(n):
        payload = {
            "session_id": f"s{i}",
            "created_at": "2026-01-01T00:00:00",
            "updated_at": f"2026-01-{i % 28 + 1:02d}T00:00:00",
            "config_name": "qianfan",
            "name": "",
            "messages": [
                {
                    "role": "user",
                    "content": "x" * 200,
                    "index": 0,
                    "id": f"s{i}_0000",
                    "qa_id": f"s{i}_qa01",
                },
                {
                    "role": "assistant",
                    "content": "y" * 300,
                    "index": 1,
                    "id": f"s{i}_0001",
                    "qa_id": f"s{i}_qa01",
                },
            ],
        }
        Path(d, f"s{i}.json").write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    return d


def main() -> None:
    print(f"{'会话数':>8} | {'旧实现 list':>14} | {'新实现 list':>14} | {'倍数':>10}")
    print("-" * 60)
    for n in (10, 100, 1000):
        d = build_sessions(n)
        # 显式绑定 d，避免 lambda 捕获循环变量（B023）
        old_ms = timeit(lambda dir=d: old_list_sessions(dir), rounds=20)

        repo = SessionRepository(Path(d), cache_size=128)
        repo.list()  # 预热索引
        new_ms = timeit(repo.list, rounds=200)

        speedup = old_ms / new_ms if new_ms > 0 else float("inf")
        print(f"{n:>8} | {old_ms:>12.2f}ms | {new_ms:>12.3f}ms | {speedup:>9.0f}x")


if __name__ == "__main__":
    main()
