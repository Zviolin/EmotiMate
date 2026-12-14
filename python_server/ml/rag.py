"""RAG 引擎：关键词索引检索。

保留原 MiniRAG 的关键词策略（对中文短查询效果稳定，无需向量模型），
但把索引构建与检索拆开，支持热重载。
"""

from __future__ import annotations

import logging
import re
import threading
from dataclasses import dataclass, field
from pathlib import Path

from core.settings import get_settings

logger = logging.getLogger(__name__)

KEYWORDS = [
    "焦虑",
    "抑郁",
    "压力",
    "孤独",
    "考试",
    "学习",
    "工作",
    "失眠",
    "生病",
    "孩子",
    "老人",
    "青少年",
    "职场",
    "家庭",
    "朋友",
    "同学",
    "同事",
    "紧张",
    "担心",
    "害怕",
    "难过",
    "伤心",
    "失落",
    "生气",
    "愤怒",
    "烦躁",
    "没考好",
    "不想学",
    "不想活",
    "没意思",
    "没人陪",
    "一个人",
]

CHUNK_SIZE = 600


@dataclass
class Chunk:
    id: int
    content: str


@dataclass
class RAGIndex:
    chunks: list[Chunk] = field(default_factory=list)
    keyword_index: dict[str, list[int]] = field(default_factory=dict)

    @classmethod
    def build(cls, text: str) -> RAGIndex:
        chunks = cls._split(text)
        index: dict[str, list[int]] = {}
        for chunk in chunks:
            lower = chunk.content.lower()
            for kw in KEYWORDS:
                if kw in lower:
                    index.setdefault(kw, []).append(chunk.id)
        return cls(chunks=chunks, keyword_index=index)

    @staticmethod
    def _split(text: str) -> list[Chunk]:
        """按 ### 分节，超过 CHUNK_SIZE 切块。"""
        chunks: list[Chunk] = []
        current = ""
        for section in text.split("###"):
            if not section.strip():
                continue
            piece = "###" + section
            if len(current) + len(piece) > CHUNK_SIZE and current:
                chunks.append(Chunk(id=len(chunks), content=current.strip()))
                current = piece
            else:
                current += piece
        if current.strip():
            chunks.append(Chunk(id=len(chunks), content=current.strip()))
        return chunks

    def retrieve(self, query: str, top_k: int = 2) -> list[Chunk]:
        hits: set[int] = set()
        for kw in KEYWORDS:
            if kw in query:
                hits.update(self.keyword_index.get(kw, []))
        if not hits:
            # 回退：按中文词命中数打分
            scored = []
            words = re.findall(r"[一-龥]{2,4}", query)
            for chunk in self.chunks:
                score = sum(1 for w in words if w in chunk.content)
                if score:
                    scored.append((score, chunk.id))
            scored.sort(reverse=True)
            hits = {cid for _, cid in scored[:top_k]}
        return [self.chunks[i] for i in sorted(hits)[:top_k] if i < len(self.chunks)]


class RAGEngine:
    def __init__(self, knowledge_path: Path | None = None):
        self._path = knowledge_path or (get_settings().base_dir / "rag" / "psychology_knowledge.md")
        self._index: RAGIndex | None = None
        self._lock = threading.RLock()

    def _ensure(self) -> RAGIndex:
        with self._lock:
            if self._index is None:
                self._index = self._load()
            return self._index

    def _load(self) -> RAGIndex:
        if not self._path.exists():
            logger.warning("知识库文件不存在: %s", self._path)
            return RAGIndex()
        text = self._path.read_text(encoding="utf-8")
        index = RAGIndex.build(text)
        logger.info("知识库加载完成: %d 块, %d 关键词", len(index.chunks), len(index.keyword_index))
        return index

    def reload(self, content: str | None = None) -> int:
        with self._lock:
            if content is not None:
                self._path.parent.mkdir(parents=True, exist_ok=True)
                self._path.write_text(content, encoding="utf-8")
            self._index = self._load()
            return len(self._index.chunks)

    def context_for(self, query: str, top_k: int = 2, max_chars: int = 150) -> str:
        chunks = self._ensure().retrieve(query, top_k)
        parts = []
        for chunk in chunks:
            content = chunk.content
            parts.append(content[:max_chars] + "..." if len(content) > max_chars else content)
        return "\n\n".join(parts)

    @property
    def status(self) -> dict:
        index = self._ensure()
        return {
            "chunk_count": len(index.chunks),
            "keyword_count": len(index.keyword_index),
            "path": str(self._path),
            "exists": self._path.exists(),
        }


_engine: RAGEngine | None = None


def get_rag() -> RAGEngine:
    global _engine
    if _engine is None:
        _engine = RAGEngine()
    return _engine
