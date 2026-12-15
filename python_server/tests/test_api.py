"""FastAPI 应用测试：会话 CRUD、健康检查、配置（不依赖 LLM）。"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from main import create_app


@pytest.fixture
def client(tmp_path, monkeypatch):
    """每个测试用独立的临时会话目录。"""
    import core.settings as settings_mod
    from core.settings import Settings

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
    # 配置目录也要隔离：否则测试会改写开发机的 config/llm_config.json
    import services.llm_service as llm_mod

    monkeypatch.setattr(llm_mod, "get_settings", lambda: settings)
    # 测试不依赖 .env 里的真实 key
    monkeypatch.setattr(settings_mod.Settings, "qianfan_api_key", "", raising=False)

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


class TestLLMConfig:
    """配置管理回归：update 曾是 delete 的错误实现，保存会把配置删掉。"""

    def _add(self, client, name="qianfan-test", **overrides):
        payload = {
            "name": name,
            "api_key": "bce-v3/test-key-123456",
            "base_url": "https://qianfan.baidubce.com/v2/tokenplan/personal",
            "model": "deepseek-v4.1-flash",
            "temperature": 0.7,
            "max_tokens": 800,
            **overrides,
        }
        r = client.post("/api/config/llm", json=payload)
        assert r.status_code == 200
        return payload

    def _names(self, client):
        return [c["name"] for c in client.get("/api/config/llm").json()["data"]["list"]]

    def test_add_and_list(self, client):
        self._add(client)
        assert "qianfan-test" in self._names(client)

    def test_update_modifies_not_deletes(self, client):
        self._add(client, max_tokens=800)
        r = client.post("/api/config/llm/update", json={"name": "qianfan-test", "max_tokens": 1500})
        assert r.status_code == 200

        # 配置必须还在，且字段被更新
        assert "qianfan-test" in self._names(client)
        cfg = next(c for c in r.json()["data"]["list"] if c["name"] == "qianfan-test")
        assert cfg["max_tokens"] == 1500
        assert cfg["model"] == "deepseek-v4.1-flash"  # 未传字段保持原值
        assert cfg["configured"] is True

    def test_update_missing_returns_404(self, client):
        r = client.post("/api/config/llm/update", json={"name": "no-such", "max_tokens": 100})
        assert r.status_code == 404

    def test_delete_removes(self, client):
        self._add(client)
        assert client.delete("/api/config/llm/qianfan-test").status_code == 200
        assert "qianfan-test" not in self._names(client)

    def test_set_active(self, client):
        self._add(client)
        r = client.post("/api/config/llm/active", json={"name": "qianfan-test"})
        assert r.status_code == 200
        cfg = next(c for c in r.json()["data"]["list"] if c["name"] == "qianfan-test")
        assert cfg["active"] is True
