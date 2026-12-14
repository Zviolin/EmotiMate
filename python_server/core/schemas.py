"""请求/响应模型。字段命名统一 snake_case（规范 08 §四）。"""

from __future__ import annotations

from pydantic import BaseModel, Field


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=8000)
    session_id: str | None = None
    config_name: str | None = None
    emotion: str = "happy"
    max_length: int | None = None


class ChatResponse(BaseModel):
    code: str = "ok"
    msg: str = "ok"
    data: dict | None = None


class SessionCreateRequest(BaseModel):
    config_name: str = ""
    name: str = ""


class SessionRenameRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)


class SessionRollbackRequest(BaseModel):
    session_id: str


class DeleteMessageRequest(BaseModel):
    session_id: str
    qa_id: str


class LLMConfigRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=64)
    api_key: str = ""
    base_url: str = "https://qianfan.baidubce.com/v2/tokenplan/personal"
    model: str = "deepseek-v4.1-flash-1017"
    temperature: float = 0.7
    max_tokens: int = 800


class ActiveConfigRequest(BaseModel):
    name: str


class TTSRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)
    emotion: str = "neutral"
    voice: str | None = None


class FDMRequest(BaseModel):
    audio_data: str = Field(..., min_length=1)
    audio_filename: str = ""
