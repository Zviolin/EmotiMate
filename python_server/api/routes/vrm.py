"""VRM 模型与动画资源路由。

前端依赖的端点：
- GET  /api/vrm/list              模型列表
- GET  /api/vrm/animations/list   待机动画列表（Action + animations）
- POST /api/vrm/upload            上传 VRM
- GET  /vrm/{name}                提供 VRM 文件（静态）
- GET  /assets/{path}             提供资源文件（静态）
"""

from __future__ import annotations

import logging
import mimetypes
import shutil
from pathlib import Path

from fastapi import APIRouter, File, UploadFile
from fastapi.responses import FileResponse, Response

from core.errors import InvalidInput, NotFound
from core.object_storage import get_storage
from core.settings import get_settings

logger = logging.getLogger(__name__)
router = APIRouter()

VRM_DIR = get_settings().assets_dir / "VRM"


def _format_size(size: int) -> str:
    for unit in ("B", "KB", "MB", "GB"):
        if size < 1024:
            return f"{size:.1f} {unit}"
        size /= 1024
    return f"{size:.1f} TB"


def _safe_child(base: Path, name: str) -> Path:
    """防止目录遍历：只允许 base 下的直接子文件。"""
    target = (base / Path(name).name).resolve()
    if not target.is_relative_to(base.resolve()):
        raise InvalidInput("非法路径")
    return target


def _list_files(directory: Path, suffix: str, url_prefix: str) -> list[dict]:
    if not directory.exists():
        return []
    items = []
    for path in sorted(directory.iterdir()):
        if not path.is_file() or path.suffix.lower() != suffix:
            continue
        stat = path.stat()
        items.append(
            {
                "name": path.name,
                "path": f"{url_prefix}/{path.name}",
                "size": stat.st_size,
                "size_formatted": _format_size(stat.st_size),
                "modified": stat.st_mtime,
            }
        )
    return items


@router.get("/vrm/list")
async def list_vrm() -> dict:
    files = _list_files(VRM_DIR, ".vrm", "/vrm")
    logger.info("VRM 列表: %d 个模型", len(files))
    return {"files": files, "count": len(files), "directory": str(VRM_DIR)}


@router.get("/vrm/animations/list")
async def list_animations() -> dict:
    actions = _list_files(VRM_DIR / "Action", ".json", "/assets/VRM/Action")
    animations = _list_files(VRM_DIR / "animations", ".json", "/assets/VRM/animations")
    return {
        "actions": {
            "name": "骨骼基础设置",
            "description": "模型的基础骨骼方向和姿态设置",
            "files": actions,
        },
        "animations": {
            "name": "待机动画",
            "description": "角色的待机循环动画",
            "files": animations,
        },
    }


@router.post("/vrm/upload")
async def upload_vrm(file: UploadFile = File(...)) -> dict:
    if not file.filename or not file.filename.lower().endswith(".vrm"):
        raise InvalidInput("只接受 .vrm 文件")

    VRM_DIR.mkdir(parents=True, exist_ok=True)
    target = _safe_child(VRM_DIR, file.filename)
    with target.open("wb") as fh:
        shutil.copyfileobj(file.file, fh)

    size = target.stat().st_size
    logger.info("VRM 上传: %s (%s)", target.name, _format_size(size))
    return {"success": True, "name": target.name, "size": size, "path": f"/vrm/{target.name}"}


# 静态资源路由：前端直接请求 /vrm/xxx 与 /assets/xxx（不带 /api 前缀）
static_router = APIRouter()


@static_router.get("/vrm/{name}")
async def get_vrm(name: str) -> FileResponse:
    target = _safe_child(VRM_DIR, name)
    if not target.is_file():
        raise NotFound(f"VRM 不存在: {name}")
    return FileResponse(target, media_type="application/octet-stream")


@static_router.get("/assets/{path:path}")
async def get_asset(path: str) -> FileResponse:
    assets_dir = get_settings().assets_dir
    target = (assets_dir / path).resolve()
    if not target.is_relative_to(assets_dir.resolve()):
        raise InvalidInput("非法路径")
    if not target.is_file():
        raise NotFound(f"资源不存在: {path}")
    return FileResponse(target)


@static_router.get("/output/{path:path}")
async def get_output(path: str) -> Response:
    """生成的 TTS 音频 / FDM 表情 JSON 静态文件（本地缺失时从 MinIO 回源）。"""
    output_dir = get_settings().output_dir.resolve()
    target = (output_dir / path).resolve()
    if not target.is_relative_to(output_dir):
        raise InvalidInput("非法路径")
    if target.is_file():
        return FileResponse(target)

    storage = get_storage()
    if storage is not None:
        rel_key = target.relative_to(output_dir).as_posix()
        data = storage.get_bytes(rel_key)
        if data is not None:
            media_type = mimetypes.guess_type(path)[0] or "application/octet-stream"
            return Response(content=data, media_type=media_type)
    raise NotFound(f"输出文件不存在: {path}")
