"""句子级 TTS / FDM 管线（从旧 llm_handler 移植并精简）。

LLM 的回复被切分为句子，每句独立做：
1. TTS 合成音频 -> /output/{session}/{qa}/audio/{qa}_{idx:04d}.mp3
2. FDM 生成表情动画 JSON -> /output/{session}/{qa}/expression/expr_{qa}_{idx:04d}.json

任意一步失败都不阻塞文本展示（success=False，audio_url/expression_url 为 None）。
"""

from __future__ import annotations

import logging
import re
from pathlib import Path

from core.object_storage import upload_output
from ml.fdm import get_fdm
from ml.tts import get_tts

logger = logging.getLogger(__name__)

# ---------- 文本清理（与旧实现一致） ----------

THINK_PATTERN = re.compile(r"<think>[\s\S]*?</think>", flags=re.IGNORECASE)
CLEAN_FORMAT_PATTERNS = (
    (re.compile(r"[#*_`~\[\](){}]"), ""),
    (re.compile(r"\|.*?\|"), ""),
    (re.compile(r"[！!?？.。]{2,}"), "。"),
    (re.compile(r"https?://\S+"), ""),
    (re.compile(r"\s+"), " "),
)
EMOJI_PATTERN = re.compile(
    "["
    "\U0001f600-\U0001f64f"
    "\U0001f300-\U0001f5ff"
    "\U0001f680-\U0001f6ff"
    "\U0001f1e0-\U0001f1ff"
    "\U00002702-\U000027b0"
    "\U000024c2-\U0001f251"
    "\U0001f900-\U0001f9ff"
    "\U0001fa00-\U0001fa6f"
    "\U0001fa70-\U0001faff"
    "\U00002600-\U000026ff"
    "]+",
    flags=re.UNICODE,
)
TTS_PUNCTUATION = "，。、；：\"\"''【】《》——…·～「」『』?!.,;:()（）[]{}〈〉〖〗〘〙〚〛‹›«»"
TTS_TRANSLATION_TABLE = str.maketrans("", "", TTS_PUNCTUATION)
WHITESPACE_PATTERN = re.compile(r"\s+")
NON_TEXT_PATTERN = re.compile(r"[^\w一-鿿㐀-䶿가-힯぀-ゟ゠-ヿ]+")

SENTENCE_ENDINGS = "。！？.!?"
EMOTION_LABELS = {
    "happy": "开心",
    "sad": "悲伤",
    "angry": "愤怒",
    "fear": "恐惧",
    "surprise": "惊讶",
    "disgust": "厌恶",
    "neutral": "平静",
}


def strip_think(text: str) -> str:
    return THINK_PATTERN.sub("", text)


def clean_text_format(text: str) -> str:
    """去掉 Markdown 标记/链接，合并重复标点，使其适合口语播报。"""
    result = text
    for pattern, repl in CLEAN_FORMAT_PATTERNS:
        result = pattern.sub(repl, result)
    return result.strip()


def filter_text_for_tts(text: str) -> str:
    """只保留可朗读的文字（去 emoji / 标点 / 空白）。"""
    if not text:
        return ""
    try:
        import emoji

        text = emoji.replace_emoji(text, "")
    except ImportError:
        text = EMOJI_PATTERN.sub("", text)
    text = text.translate(TTS_TRANSLATION_TABLE)
    text = WHITESPACE_PATTERN.sub("", text)
    text = NON_TEXT_PATTERN.sub("", text)
    return text.strip()


def split_sentences(text: str) -> list[str]:
    """按中英文句末标点切句，保留标点。"""
    if not text:
        return []
    sentences: list[str] = []
    current = ""
    for char in text:
        current += char
        if char in SENTENCE_ENDINGS:
            sentence = current.strip()
            if sentence:
                sentences.append(sentence)
            current = ""
    if current.strip():
        sentences.append(current.strip())
    return sentences


def truncate_text(text: str, max_length: int | None) -> str:
    """按最大长度截断，优先截在最后一个完整句末。"""
    if not max_length or len(text) <= max_length:
        return text
    truncate_pos = max_length
    floor = max(int(max_length * 0.8), 0)
    for i in range(max_length, floor - 1, -1):
        if i < len(text) and text[i] in SENTENCE_ENDINGS:
            truncate_pos = i + 1
            break
    return text[:truncate_pos]


def prepare_sentence(sentence: str, emotion: str) -> tuple[str, str, str]:
    """返回 (clean_text, display_text, tts_text)。"""
    clean = clean_text_format(strip_think(sentence))
    label = EMOTION_LABELS.get(emotion, "平静")
    marked = f"（{label}）{clean}"
    tts_text = filter_text_for_tts(clean) or clean
    display_text = filter_text_for_tts(marked) or marked
    return clean, display_text, tts_text


async def process_sentence(
    sentence: str,
    idx: int,
    *,
    session_id: str,
    qa_id: str,
    emotion: str,
    audio_dir: Path,
    expression_dir: Path,
) -> dict:
    """单句 TTS + FDM，返回可直接作为 sentence 事件负载的 dict。"""
    clean, display_text, tts_text = prepare_sentence(sentence, emotion)
    result: dict = {
        "index": idx,
        "text": clean,
        "marked_text": display_text,
        "emotion": emotion,
        "audio_url": None,
        "expression_url": None,
        "audio_duration": None,
        "success": False,
    }

    audio_filename = f"{qa_id}_{idx:04d}.mp3"
    try:
        tts = await get_tts().synthesize(
            tts_text, emotion=emotion, output_dir=audio_dir, filename=audio_filename
        )
        audio_bytes = Path(tts.audio_path).read_bytes()
    except Exception as exc:  # 网络/引擎异常都不能中断对话
        logger.warning("TTS 合成失败（第 %d 句）: %s", idx, exc)
        result["error"] = f"TTS 合成失败: {exc}"
        return result

    result.update(
        audio_url=f"/output/{session_id}/{qa_id}/audio/{audio_filename}",
        audio_duration=tts.duration,
        success=True,
    )
    upload_output(f"{session_id}/{qa_id}/audio/{audio_filename}", audio_dir / audio_filename)

    try:
        fdm_result = await get_fdm().audio_to_expression(
            audio_bytes, audio_filename, output_dir=expression_dir
        )
        expr_name = fdm_result.get("expression_filename")
        if expr_name:
            result["expression_url"] = f"/output/{session_id}/{qa_id}/expression/{expr_name}"
            upload_output(
                f"{session_id}/{qa_id}/expression/{expr_name}", expression_dir / expr_name
            )
    except Exception as exc:  # 模型未部署/推理失败时降级为纯语音
        logger.warning("FDM 生成失败（第 %d 句）: %s", idx, exc)

    return result
