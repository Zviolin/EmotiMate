#!/usr/bin/env python3
"""分段并行下载 torch wheel（应对国内到 PyTorch 官方源的不稳定）。

用法：python tools/fetch_torch.py
输出：.docker-cache/torch-*.whl
"""
from __future__ import annotations

import concurrent.futures as cf
import hashlib
import sys
import urllib.request
from pathlib import Path

URL = "https://download-r2.pytorch.org/whl/cpu/torch-2.6.0%2Bcpu-cp310-cp310-linux_x86_64.whl"
TOTAL = 178630806
CHUNK = 16 * 1024 * 1024  # 16 MB 每段
RETRIES = 5
OUT_DIR = Path(__file__).resolve().parent.parent / ".docker-cache"
OUT_FILE = OUT_DIR / "torch-2.6.0+cpu-cp310-cp310-linux_x86_64.whl"


def fetch_range(start: int, end: int, attempt: int = 1) -> bytes:
    """下载 [start, end] 字节区间。"""
    req = urllib.request.Request(URL, headers={"Range": f"bytes={start}-{end}"})
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            return resp.read()
    except Exception as exc:  # noqa: BLE001
        if attempt >= RETRIES:
            raise RuntimeError(f"段 {start}-{end} 下载失败: {exc}") from exc
        return fetch_range(start, end, attempt + 1)


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    ranges = [(s, min(s + CHUNK - 1, TOTAL - 1)) for s in range(0, TOTAL, CHUNK)]
    print(f"总大小 {TOTAL / 1e6:.1f} MB，分 {len(ranges)} 段并行下载")

    parts: dict[int, bytes] = {}
    done = 0
    print("开始下载...", flush=True)
    with cf.ThreadPoolExecutor(max_workers=3) as pool:
        futures = {pool.submit(fetch_range, s, e): i for i, (s, e) in enumerate(ranges)}
        for fut in cf.as_completed(futures):
            idx = futures[fut]
            parts[idx] = fut.result()
            done += 1
            print(f"  完成 {done}/{len(ranges)} 段", flush=True)

    data = b"".join(parts[i] for i in range(len(ranges)))
    if len(data) != TOTAL:
        print(f"大小不符: {len(data)} != {TOTAL}", file=sys.stderr)
        return 1

    OUT_FILE.write_bytes(data)
    digest = hashlib.sha256(data).hexdigest()
    print(f"已保存 {OUT_FILE} ({len(data) / 1e6:.1f} MB)")
    print(f"SHA256: {digest}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
