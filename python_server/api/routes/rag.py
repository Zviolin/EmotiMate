"""RAG 路由。"""

from __future__ import annotations

from fastapi import APIRouter

from ml.rag import get_rag

router = APIRouter()


@router.get("/rag/status")
async def status() -> dict:
    return {"code": "ok", "msg": "ok", "data": get_rag().status}


@router.post("/rag/retrieve")
async def retrieve(body: dict) -> dict:
    query = body.get("query", "")
    top_k = int(body.get("top_k", 2))
    return {
        "code": "ok",
        "msg": "ok",
        "data": {"context": get_rag().context_for(query, top_k)},
    }


@router.post("/rag/reload")
async def reload(body: dict | None = None) -> dict:
    content = (body or {}).get("content")
    count = get_rag().reload(content)
    return {"code": "ok", "msg": "ok", "data": {"chunk_count": count}}
