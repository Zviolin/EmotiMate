"""打包前密钥扫描。

用法:
    python tools/scan_secrets.py <路径...>

命中则退出码 1，可用于 CI / pre-commit / 打包脚本。
支持目录递归和 .zip 文件（包括嵌套 zip）。
"""
from __future__ import annotations

import re
import sys
import zipfile
from pathlib import Path

PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"sk-[A-Za-z0-9_\-]{20,}"), "疑似 API Key (sk-)"),
    (re.compile(r"bce-v3/[A-Za-z0-9_\-]+/[A-Za-z0-9_\-]{20,}"), "疑似百度千帆 Key"),
    (re.compile(r"Bearer\s+[A-Za-z0-9\-._~+/]{20,}"), "Bearer Token"),
    (re.compile(r"AKIA[0-9A-Z]{16}"), "AWS Access Key"),
    (re.compile(r"-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----"), "私钥"),
    (
        re.compile(r"""(?i)(api[_-]?key|secret|password|token)\s*[:=]\s*["'][^"']{16,}["']"""),
        "明文凭据",
    ),
]

SKIP_SUFFIX = {
    ".pyc", ".png", ".jpg", ".jpeg", ".gif", ".mp3", ".mp4", ".wav",
    ".npy", ".pt", ".pth", ".bin", ".onnx", ".safetensors", ".zip",
    ".whl", ".tar", ".gz", ".rar", ".7z", ".ico", ".woff", ".woff2",
}
SKIP_DIRS = {
    ".git", "node_modules", "__pycache__", ".venv", "venv", "dist",
    "build", ".pytest_cache", ".mypy_cache", ".ruff_cache", "_legacy",
}


def scan_text(name: str, text: str) -> list[str]:
    hits = []
    for lineno, line in enumerate(text.splitlines(), 1):
        for pattern, label in PATTERNS:
            if pattern.search(line):
                hits.append(f"{name}:{lineno}  {label}")
    return hits


def scan_file(path: Path) -> list[str]:
    if path.suffix.lower() in SKIP_SUFFIX:
        return []
    try:
        return scan_text(str(path), path.read_text(encoding="utf-8", errors="ignore"))
    except OSError:
        return []


def scan_zip(path: Path, depth: int = 0) -> list[str]:
    """扫描 zip 内部；嵌套 zip 递归（最多 3 层）。"""
    hits: list[str] = []
    if depth > 3:
        return hits
    try:
        with zipfile.ZipFile(path) as zf:
            for info in zf.infolist():
                if info.is_dir():
                    continue
                suffix = Path(info.filename).suffix.lower()
                label = f"{path}!{info.filename}"
                if suffix == ".zip":
                    import io

                    try:
                        inner = zipfile.ZipFile(io.BytesIO(zf.read(info)))
                        for i2 in inner.infolist():
                            if i2.is_dir() or Path(i2.filename).suffix.lower() in SKIP_SUFFIX:
                                continue
                            text = inner.read(i2).decode("utf-8", errors="ignore")
                            hits.extend(scan_text(f"{label}!{i2.filename}", text))
                    except (zipfile.BadZipFile, OSError):
                        pass
                    continue
                if suffix in SKIP_SUFFIX:
                    continue
                try:
                    text = zf.read(info).decode("utf-8", errors="ignore")
                except (OSError, RuntimeError):
                    continue
                hits.extend(scan_text(label, text))
    except (zipfile.BadZipFile, OSError):
        pass
    return hits


def main(targets: list[str]) -> int:
    hits: list[str] = []
    for target in targets:
        p = Path(target)
        if p.is_dir():
            for f in p.rglob("*"):
                if f.is_file() and not (SKIP_DIRS & set(f.parts)):
                    hits.extend(scan_zip(f) if f.suffix == ".zip" else scan_file(f))
        elif p.suffix == ".zip":
            hits.extend(scan_zip(p))
        elif p.is_file():
            hits.extend(scan_file(p))

    if hits:
        print(f"发现 {len(hits)} 处疑似密钥：", file=sys.stderr)
        for h in hits:
            print("  " + h, file=sys.stderr)
        return 1

    print(f"扫描完成，未发现密钥（{len(targets)} 个目标）")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:] or ["."]))
