"""FastAPI 应用测试：会话 CRUD、健康检查、配置（不依赖 LLM）。"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from main import create_app


@pytest.fixture
def client(tmp_path, monkeypatch):
    """每个测试用独立的临时会话目录。"""
    from core.settings import Settings, get_settings
    import core.settings as settings_mod

    settings = Settings(
        sessions_dir=tmp_path / "sessions",
        config_dir=tmp_path / "config",
        output_dir=tmp_path / "output",
    )
    settings.ensure_dirs()
    monkeypatch.setattr(settings_mod, "_settings", settings)
    monkeypatch.setattr(settings_mod, "get_settings", lambda: settings)
    # 让 main 里的 get_settings 也返回临时配置
    import main as main_mod
    monkeypatch.setattr(main_mod, "get_settings", lambda: settings)
    import core.sessions as sessions_mod
    monkeypatch.setattr(sessions_mod, "get_settings", lambda: settings)

    app = create_app()
    with TestClient(app) as c:
        yield c


class TestHealth:
    def test_health_ok(self, client):
        r = client.get("/api/health")
        assert r.status_code == 200
        body = r.json()
        assert body["code"] == "ok"
        assert body["data"]["status"] == "healthy"

    def test_stats(self, client):
        r = client.get("/api/stats")
        assert r.status_code == 200
        assert "session_count" in r.json()["data"]


class TestSessions:
    def test_create_and_list(self, client):
        r = client.post("/api/sessions", json={"config_name": "qianfan", "name": "测试"})
        assert r.status_code == 200
        sid = r.json()["data"]["session_id"]

        lst = client.get("/api/sessions").json()["data"]["list"]
        assert any(s["session_id"] == sid for s in lst)

    def test_get_session(self, client):
        sid = client.post("/api/sessions", json={}).json()["data"]["session_id"]
        r = client.get(f"/api/sessions/{sid}")
        assert r.status_code == 200
        assert r.json()["data"]["session_id"] == sid

    def test_get_missing_returns_404(self, client):
        r = client.get("/api/sessions/does-not-exist")
        assert r.status_code == 404
        assert r.json()["code"] == "not_found"

    def test_rename(self, client):
        sid = client.post("/api/sessions", json={}).json()["data"]["session_id"]
        r = client.patch(f"/api/sessions/{sid}", json={"name": "新名字"})
        assert r.status_code == 200
        assert r.json()["data"]["name"] == "新名字"

    def test_delete(self, client):
        sid = client.post("/api/sessions", json={}).json()["data"]["session_id"]
        assert client.delete(f"/api/sessions/{sid}").status_code == 200
        assert client.get(f"/api/sessions/{sid}").status_code == 404

    def test_delete_missing_returns_404(self, client):
        assert client.delete("/api/sessions/nope").status_code == 404

    def test_rollback(self, client):
        sid = client.post("/api/sessions", json={}).json()["data"]["session_id"]
        repo = client.app.state.sessions
        s = repo.get(sid)
        s.append("user", "问题")
        s.append("assistant", "回答")
        repo.save(s)

        r = client.post("/api/sessions/rollback", json={"session_id": sid})
        assert r.status_code == 200
        assert len(repo.get(sid).messages) == 0


class TestValidation:
    def test_empty_message_rejected(self, client):
        r = client.post("/api/chat", json={"message": ""})
        assert r.status_code == 422

    def test_oversized_message_rejected(self, client):
        r = client.post("/api/chat", json={"message": "x" * 9000})
        assert r.status_code == 422

    def test_unknown_route_404(self, client):
        assert client.get("/api/nonexistent").status_code == 404
