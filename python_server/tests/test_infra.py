"""基础设施装配测试：可插拔会话存储 / Redis 缓存语义 / MinIO 回源 / FDM 微服务。"""

from __future__ import annotations

import asyncio
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from core.sessions import Session, SessionRepository


class FakeStore:
    """内存版 SessionStore（模拟 MySQL）。"""

    def __init__(self):
        self.sessions: dict[str, Session] = {}
        self.write_calls = 0

    def load_index(self):
        return {sid: s.summary() for sid, s in self.sessions.items()}

    def load(self, session_id):
        s = self.sessions.get(session_id)
        return Session.from_dict(s.to_dict()) if s else None

    def write(self, session):
        self.write_calls += 1
        self.sessions[session.session_id] = Session.from_dict(session.to_dict())

    def delete(self, session_id):
        return self.sessions.pop(session_id, None) is not None


class FakeCache:
    """内存版 SessionCache（模拟 Redis）。"""

    def __init__(self):
        self.objects: dict[str, dict] = {}
        self.index: dict | None = None

    def get_session(self, sid):
        return self.objects.get(sid)

    def set_session(self, sid, data):
        self.objects[sid] = data

    def delete_session(self, sid):
        self.objects.pop(sid, None)

    def get_index(self):
        return self.index

    def set_index(self, index):
        self.index = dict(index)

    def delete_index(self):
        self.index = None


class TestSessionRepositoryBackends:
    def test_uses_pluggable_store(self):
        store, cache = FakeStore(), FakeCache()
        repo = SessionRepository(store=store, cache=cache)
        repo.list()  # 加载索引
        s = repo.create("cfg")
        s.append("user", "hi")
        repo.save(s)

        assert s.session_id in store.sessions
        assert store.write_calls == 2
        assert cache.get_session(s.session_id)["messages"][0]["content"] == "hi"
        assert s.session_id in cache.get_index()

    def test_second_replica_reads_session_from_cache(self):
        store, cache = FakeStore(), FakeCache()
        repo1 = SessionRepository(store=store, cache=cache)
        s = repo1.create()
        s.append("user", "hello")
        repo1.save(s)

        # 模拟另一个实例：本地 LRU 为空，store 里故意删掉（只留 Redis）也能读到
        store.sessions.clear()
        repo2 = SessionRepository(store=store, cache=cache)
        got = repo2.get(s.session_id)
        assert got.messages[0].content == "hello"

    def test_index_cached_in_cache_backend(self):
        store, cache = FakeStore(), FakeCache()
        repo1 = SessionRepository(store=store, cache=cache)
        repo1.create()
        repo1.list()
        assert cache.index is not None and len(cache.index) == 1

        # 第二个实例直接从 Redis 拿索引，不扫 store
        class ExplodingStore(FakeStore):
            def load_index(self):
                raise AssertionError("不应回源 store.load_index")

        repo2 = SessionRepository(store=ExplodingStore(), cache=cache)
        assert len(repo2.list()) == 1

    def test_delete_updates_cache_and_index(self):
        store, cache = FakeStore(), FakeCache()
        repo = SessionRepository(store=store, cache=cache)
        s = repo.create()
        repo.list()
        repo.delete(s.session_id)

        assert s.session_id not in store.sessions
        assert cache.get_session(s.session_id) is None
        assert s.session_id not in cache.index

    def test_save_before_index_load_invalidates_cached_index(self):
        store, cache = FakeStore(), FakeCache()
        repo1 = SessionRepository(store=store, cache=cache)
        repo1.list()  # 建立空索引并写入 cache

        repo2 = SessionRepository(store=store, cache=cache)
        s = repo2.create()  # repo2 尚未加载索引 → 应让 cache 索引失效
        assert cache.index is None
        repo3 = SessionRepository(store=store, cache=cache)
        assert s.session_id in [x["session_id"] for x in repo3.list()]

    def test_default_file_store_still_works(self, tmp_path):
        repo = SessionRepository(sessions_dir=tmp_path / "s")
        s = repo.create()
        s.append("user", "x")
        repo.save(s)
        assert (tmp_path / "s" / f"{s.session_id}.json").is_file()
        assert (
            SessionRepository(sessions_dir=tmp_path / "s").get(s.session_id).messages[0].content
            == "x"
        )


class TestObjectStorageIntegration:
    def test_output_route_falls_back_to_minio(self, tmp_path, monkeypatch):
        from api.routes import vrm

        class FakeStorage:
            def __init__(self):
                self.keys: list[str] = []
                self.blobs = {"abc/audio/a.mp3": b"MP3DATA"}

            def put_file(self, key, local_path):
                self.keys.append(key)
                return True

            def get_bytes(self, key):
                return self.blobs.get(key)

        fake = FakeStorage()
        monkeypatch.setattr(vrm, "get_storage", lambda: fake)

        class S:
            output_dir = tmp_path

        monkeypatch.setattr(vrm, "get_settings", lambda: S())
        resp = asyncio.run(vrm.get_output("abc/audio/a.mp3"))
        assert resp.status_code == 200
        assert resp.body == b"MP3DATA"
        assert resp.media_type == "audio/mpeg"

        from core.errors import NotFound

        with pytest.raises(NotFound):
            asyncio.run(vrm.get_output("abc/audio/missing.mp3"))

    def test_upload_output_uses_storage(self, tmp_path, monkeypatch):
        from core import object_storage

        class FakeStorage:
            def __init__(self):
                self.keys = []

            def put_file(self, key, local_path):
                self.keys.append((key, Path(local_path).read_bytes()))
                return True

        fake = FakeStorage()
        monkeypatch.setattr(object_storage, "get_storage", lambda: fake)
        f = tmp_path / "a.mp3"
        f.write_bytes(b"xyz")
        assert object_storage.upload_output("s/q/audio/a.mp3", f) is True
        assert fake.keys == [("s/q/audio/a.mp3", b"xyz")]

    def test_upload_output_noop_without_storage(self, tmp_path, monkeypatch):
        from core import object_storage

        monkeypatch.setattr(object_storage, "get_storage", lambda: None)
        assert object_storage.upload_output("x", tmp_path / "nope") is True


class TestFdmService:
    def test_health(self):
        from fdm_service.main import app

        with TestClient(app) as c:
            r = c.get("/health")
            assert r.status_code == 200
            body = r.json()
            assert body["status"] == "ok"
            assert isinstance(body["model_available"], bool)

    def test_unavailable_inference_returns_503(self, monkeypatch):
        import fdm_service.main as fdm_main

        monkeypatch.setattr(fdm_main, "_model_available", lambda: False)
        with TestClient(fdm_main.app) as c:
            r = c.post("/audio2expression", files={"audio": ("a.wav", b"RIFF", "audio/wav")})
            assert r.status_code == 503
            assert r.json()["success"] is False

    def test_backend_fdm_health_reflects_engine_state(self, tmp_path, monkeypatch):
        from fastapi.testclient import TestClient

        import core.settings as settings_mod
        import main as main_mod
        from api.routes import fdm as fdm_route

        class FakeEngine:
            def __init__(self, ok: bool):
                self.ok = ok

            async def is_available(self) -> bool:
                return self.ok

        settings = settings_mod.Settings(
            sessions_dir=tmp_path / "sessions",
            config_dir=tmp_path / "config",
            output_dir=tmp_path / "output",
            session_backend="file",
        )
        settings.ensure_dirs()
        monkeypatch.setattr(settings_mod, "_settings", settings)
        app = main_mod.create_app()
        with TestClient(app) as c:
            monkeypatch.setattr(fdm_route, "get_fdm", lambda: FakeEngine(False))
            r = c.get("/api/fdm/health")
            assert r.status_code == 200
            assert r.json()["data"]["model_available"] is False

            monkeypatch.setattr(fdm_route, "get_fdm", lambda: FakeEngine(True))
            r = c.get("/api/fdm/health")
            assert r.json()["data"]["model_available"] is True

            health = c.get("/api/health").json()["data"]
            assert health["session_store"] == "FileSessionStore"
            assert health["session_cache"] == "none"
