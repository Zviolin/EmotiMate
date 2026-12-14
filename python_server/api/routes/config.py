"""配置路由：LLM 配置管理。"""

from __future__ import annotations

from fastapi import APIRouter, Depends

from api.deps import get_llm
from models.schemas import ActiveConfigRequest, LLMConfigRequest
from services.llm_service import LLMConfig, LLMService

router = APIRouter()


@router.get("/config/llm")
async def list_llm_configs(svc: LLMService = Depends(get_llm)) -> dict:
    return {"code": "ok", "msg": "ok", "data": {"list": svc._store.list()}}


@router.post("/config/llm")
async def add_llm_config(body: LLMConfigRequest, svc: LLMService = Depends(get_llm)) -> dict:
    svc._store.add(
        LLMConfig(
            name=body.name,
            api_key=body.api_key,
            base_url=body.base_url,
            model=body.model,
            temperature=body.temperature,
            max_tokens=body.max_tokens,
        )
    )
    return {"code": "ok", "msg": "ok", "data": {"list": svc._store.list()}}


@router.delete("/config/llm/{name}")
async def delete_llm_config(name: str, svc: LLMService = Depends(get_llm)) -> dict:
    svc._store.delete(name)
    return {"code": "ok", "msg": "ok", "data": {"list": svc._store.list()}}


@router.post("/config/llm/active")
async def set_active_config(body: ActiveConfigRequest, svc: LLMService = Depends(get_llm)) -> dict:
    svc._store.set_active(body.name)
    return {"code": "ok", "msg": "ok", "data": {"list": svc._store.list()}}
