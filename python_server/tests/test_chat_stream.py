"""句子级 TTS/FDM 管线与流式对话 SSE 事件测试。

回归背景：重构后 stream() 只发 text_chunk，前端 ChatFeature 只认 sentence 事件
（marked_text/text），导致所有回复都显示为"抱歉，没有收到回复。"
"""

from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from core.sessions import SessionRepository
from services import sentence_pipeline as sp
from services.chat_service import ChatService


class FakeLLM:
    def __init__(self, reply: str = "你好。今天过得怎么样？"):
        self.reply = reply
        self.calls: list[list[dict]] = []

    async def stream(self, messages, config_name=None):
        self.calls.append(list(messages))
        for i in range(0, len(self.reply), 2):
            yield self.reply[i : i + 2]

    async def complete(self, messages, config_name=None):
        return self.reply

    async def aclose(self):
        pass


class FakeTTS:
    def __init__(self, fail: bool = False):
        self.fail = fail
        self.calls: list[str] = []

    async def synthesize(self, text, emotion="neutral", voice=None, output_dir=None, filename=None):
        if self.fail:
            raise RuntimeError("tts down")
        self.calls.append(text)
        path = Path(output_dir) / (filename or "tts.mp3")
        path.write_bytes(b"ID3fake")
        return SimpleNamespace(audio_path=str(path), duration=1.5)


class FakeFDM:
    def __init__(self, fail: bool = False):
        self.fail = fail

    async def audio_to_expression(self, audio_bytes, audio_filename="", output_dir=None):
        if self.fail:
            raise RuntimeError("lam missing")
        path = Path(output_dir) / f"expr_{Path(audio_filename).stem}.json"
        path.write_text("{}", encoding="utf-8")
        return {"expression_filename": path.name}


@pytest.fixture
def temp_settings(tmp_path, monkeypatch):
    import core.settings as settings_mod

    settings = settings_mod.Settings(
        sessions_dir=tmp_path / "sessions",
        config_dir=tmp_path / "config",
        output_dir=tmp_path / "output",
    )
    settings.ensure_dirs()
    monkeypatch.setattr(settings_mod, "_settings", settings)
    return settings


@pytest.fixture
def fakes(monkeypatch):
    tts, fdm = FakeTTS(), FakeFDM()
    monkeypatch.setattr(sp, "get_tts", lambda: tts)
    monkeypatch.setattr(sp, "get_fdm", lambda: fdm)
    return tts, fdm


def _events(sse_chunks: list[str]) -> list[dict]:
    out = []
    for chunk in sse_chunks:
        for line in chunk.splitlines():
            if line.startswith("data: "):
                out.append(json.loads(line[6:]))
    return out


async def _collect(svc: ChatService, *args, **kwargs) -> list[dict]:
    return _events([chunk async for chunk in svc.stream(*args, **kwargs)])


# ---------------- 纯函数 ----------------


class TestTextPipeline:
    def test_split_sentences(self):
        assert sp.split_sentences("你好。今天怎么样？我很好！") == [
            "你好。",
            "今天怎么样？",
            "我很好！",
        ]
        assert sp.split_sentences("Hello world. Bye!") == ["Hello world.", "Bye!"]
        assert sp.split_sentences("没有标点") == ["没有标点"]
        assert sp.split_sentences("") == []

    def test_clean_text_format(self):
        assert sp.clean_text_format("**你好**\n\n世界！！！") == "你好 世界。"
        assert sp.clean_text_format("看 https://example.com/x 这里") == "看 这里"
        assert sp.clean_text_format("| 表格 |内容") == "内容"

    def test_filter_text_for_tts(self):
        assert sp.filter_text_for_tts("你好，世界！😀") == "你好世界"
        assert sp.filter_text_for_tts("") == ""

    def test_truncate_text_prefers_sentence_end(self):
        text = "第一句话。第二句话比较长一些。第三句话。"
        assert sp.truncate_text(text, 12) == "第一句话。第二句话比较长"
        assert sp.truncate_text(text, None) == text
        assert sp.truncate_text(text, 100) == text

    def test_prepare_sentence(self):
        clean, display, tts_text = sp.prepare_sentence("你好呀！", "happy")
        assert clean == "你好呀！"
        assert "开心" in display and "你好呀" in display
        assert tts_text == "你好呀"

    def test_strip_think(self):
        assert sp.strip_think("<think>思考</think>答案") == "答案"


# ---------------- ChatService.stream ----------------


class TestChatStream:
    @pytest.mark.asyncio
    async def test_emits_sentence_events_with_files(self, temp_settings, fakes):
        tts, _fdm = fakes
        repo = SessionRepository(sessions_dir=temp_settings.sessions_dir)
        svc = ChatService(repo, FakeLLM("你好。今天过得怎么样？"))

        events = await _collect(svc, "嗨")
        types = [e["type"] for e in events]
        assert types[0] == "session_id"
        assert types[1:] == ["sentence", "sentence", "done"]

        sid = events[0]["session_id"]
        first, second = events[1], events[2]
        assert first["sentence_index"] == 0 and second["sentence_index"] == 1
        assert first["total_sentences"] == 2 == second["total_sentences"]
        assert first["marked_text"] and "你好" in first["marked_text"]
        assert first["qa_folder"] == second["qa_folder"]
        qa_folder = first["qa_folder"]
        assert qa_folder.startswith(f"{sid}/qa_")

        # 音频与表情文件真实落盘，URL 与前端约定一致
        assert (
            first["audio_url"] == f"/output/{qa_folder}/audio/{qa_folder.split('/')[-1]}_0000.mp3"
        )
        assert second["audio_url"].endswith("_0001.mp3")
        assert first["expression_url"].endswith("_0000.json")
        assert first["success"] is True
        qa_dir = temp_settings.output_dir / qa_folder
        assert (qa_dir / "audio" / f"{qa_folder.split('/')[-1]}_0000.mp3").is_file()
        assert (qa_dir / "expression" / f"expr_{qa_folder.split('/')[-1]}_0000.json").is_file()
        assert len(tts.calls) == 2

        # 会话保存了 assistant 消息与回放字段
        session = repo.get(sid)
        assert [m.role for m in session.messages] == ["user", "assistant"]
        assert session.messages[1].content == "你好。今天过得怎么样？"
        assert session.messages[1].qa_folder == qa_folder
        assert session.messages[1].total_sentences == 2
        assert session.name == "嗨"

    @pytest.mark.asyncio
    async def test_degrades_when_tts_fails(self, temp_settings, monkeypatch):
        monkeypatch.setattr(sp, "get_tts", lambda: FakeTTS(fail=True))
        monkeypatch.setattr(sp, "get_fdm", lambda: FakeFDM())
        repo = SessionRepository(sessions_dir=temp_settings.sessions_dir)
        svc = ChatService(repo, FakeLLM("你好。"))

        events = await _collect(svc, "嗨")
        sentence = events[1]
        assert sentence["type"] == "sentence"
        assert sentence["text"] == "你好。"
        assert sentence["marked_text"]
        assert sentence["audio_url"] is None
        assert sentence["success"] is False
        assert events[-1]["type"] == "done"
        # 文本仍然保存
        assert repo.get(events[0]["session_id"]).messages[1].content == "你好。"

    @pytest.mark.asyncio
    async def test_degrades_when_fdm_unavailable(self, temp_settings, monkeypatch):
        monkeypatch.setattr(sp, "get_tts", lambda: FakeTTS())
        monkeypatch.setattr(sp, "get_fdm", lambda: FakeFDM(fail=True))
        repo = SessionRepository(sessions_dir=temp_settings.sessions_dir)
        svc = ChatService(repo, FakeLLM("你好。"))

        events = await _collect(svc, "嗨")
        sentence = events[1]
        assert sentence["audio_url"]
        assert sentence["expression_url"] is None
        assert sentence["success"] is True

    @pytest.mark.asyncio
    async def test_empty_reply_emits_error(self, temp_settings, fakes):
        repo = SessionRepository(sessions_dir=temp_settings.sessions_dir)
        svc = ChatService(repo, FakeLLM(""))
        events = await _collect(svc, "嗨")
        assert [e["type"] for e in events] == ["session_id", "error", "done"]

    @pytest.mark.asyncio
    async def test_second_turn_includes_history(self, temp_settings, fakes):
        repo = SessionRepository(sessions_dir=temp_settings.sessions_dir)
        llm = FakeLLM("你好。")
        svc = ChatService(repo, llm)
        events = await _collect(svc, "第一句")
        sid = events[0]["session_id"]
        await _collect(svc, "第二句", session_id=sid)

        assert len(llm.calls) == 2
        second_prompt = llm.calls[1]
        assert [m["role"] for m in second_prompt] == ["user", "assistant", "user"]
        assert second_prompt[0]["content"] == "第一句"
        assert second_prompt[1]["content"] == "你好。"
        assert second_prompt[2]["content"] == "第二句"


# ---------------- HTTP 层 ----------------


@pytest.fixture
def client(temp_settings, fakes, monkeypatch):
    import main as main_mod

    app = main_mod.create_app()
    with TestClient(app) as c:
        c.app.state.chat = ChatService(c.app.state.sessions, FakeLLM("你好。"))
        yield c


class TestChatStreamEndpoint:
    def test_stream_endpoint_returns_sentence_events(self, client):
        r = client.post("/api/chat/stream", json={"message": "嗨", "max_length": 150})
        assert r.status_code == 200
        assert r.headers["content-type"].startswith("text/event-stream")
        assert "charset=utf-8" in r.headers["content-type"]
        events = _events([r.text])
        assert [e["type"] for e in events] == ["session_id", "sentence", "done"]
        assert events[1]["marked_text"]
        assert events[1]["audio_url"].startswith("/output/")

    def test_output_static_route(self, client, temp_settings):
        target = temp_settings.output_dir / "demo" / "audio" / "a.mp3"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(b"ID3abc")
        r = client.get("/output/demo/audio/a.mp3")
        assert r.status_code == 200
        assert r.content == b"ID3abc"
        assert client.get("/output/demo/audio/missing.mp3").status_code == 404

    def test_output_route_blocks_traversal(self, client, temp_settings):
        secret = temp_settings.config_dir / "secret.json"
        secret.parent.mkdir(parents=True, exist_ok=True)
        secret.write_text("{}", encoding="utf-8")
        r = client.get("/output/%2e%2e/config/secret.json")
        assert r.status_code in (400, 404, 422)
        assert r.status_code != 200
