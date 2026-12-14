"""会话路由。"""

from __future__ import annotations

from fastapi import APIRouter, Depends

from api.deps import get_sessions
from core.sessions import SessionRepository
from models.schemas import (
    DeleteMessageRequest,
    SessionCreateRequest,
    SessionRenameRequest,
    SessionRollbackRequest,
)

router = APIRouter()


@router.get("/sessions")
async def list_sessions(repo: SessionRepository = Depends(get_sessions)) -> dict:
    return {"code": "ok", "msg": "ok", "data": {"list": repo.list()}}


@router.post("/sessions")
async def create_session(
    body: SessionCreateRequest, repo: SessionRepository = Depends(get_sessions)
) -> dict:
    session = repo.create(body.config_name)
    if body.name:
        session.name = body.name
        repo.save(session)
    return {"code": "ok", "msg": "ok", "data": session.summary()}


@router.get("/sessions/{session_id}")
async def get_session(session_id: str, repo: SessionRepository = Depends(get_sessions)) -> dict:
    return {"code": "ok", "msg": "ok", "data": repo.get(session_id).to_dict()}


@router.delete("/sessions/{session_id}")
async def delete_session(session_id: str, repo: SessionRepository = Depends(get_sessions)) -> dict:
    repo.delete(session_id)
    return {"code": "ok", "msg": "ok", "data": None}


@router.patch("/sessions/{session_id}")
async def rename_session(
    session_id: str,
    body: SessionRenameRequest,
    repo: SessionRepository = Depends(get_sessions),
) -> dict:
    return {"code": "ok", "msg": "ok", "data": repo.rename(session_id, body.name).summary()}


@router.post("/sessions/rollback")
async def rollback_session(
    body: SessionRollbackRequest, repo: SessionRepository = Depends(get_sessions)
) -> dict:
    return {"code": "ok", "msg": "ok", "data": repo.rollback(body.session_id).summary()}


@router.post("/sessions/delete-message")
async def delete_message(
    body: DeleteMessageRequest, repo: SessionRepository = Depends(get_sessions)
) -> dict:
    return {
        "code": "ok",
        "msg": "ok",
        "data": repo.delete_message(body.session_id, body.qa_id).summary(),
    }
