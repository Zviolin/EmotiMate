/** 对话流式事件处理：sendMessage 与 sendAudioMessage 共用的逻辑。 */
import type { ChatMessage } from '../types';
import { stripThink } from './text';

export interface SentenceContext {
  assistantMessage: ChatMessage;
  /** 记录 qa_folder / total_sentences，供播放队列使用。 */
  onMeta?: (meta: { qaFolder?: string; totalSentences?: number }) => void;
  /** 收到一条带音频的句子，加入播放队列。 */
  onAudio?: (item: { text: string; audioUrl?: string; audioData?: string; audioFormat?: string; expressionUrl?: string }) => void;
}

/**
 * 处理一条 `sentence` 事件：追加文本、记录元信息、入队播放。
 *
 * 返回 true 表示文本有更新，调用方需要刷新消息列表。
 */
export function applySentenceEvent(
  event: Record<string, unknown>,
  ctx: SentenceContext,
): boolean {
  const raw = (event.marked_text as string) || (event.text as string);
  if (!raw) return false;

  const clean = stripThink(raw);
  if (!clean || ctx.assistantMessage.content.endsWith(clean)) return false;

  ctx.assistantMessage.content += clean;

  const msg = ctx.assistantMessage as ChatMessage & Record<string, unknown>;
  if (event.expression_url) msg.expressionUrl = event.expression_url;
  if (event.audio_url) msg.audioUrl = event.audio_url;
  if (event.audio_data) {
    msg.audioData = event.audio_data;
    msg.audioFormat = (event.audio_format as string) || 'mp3';
  }
  if (event.qa_folder) msg.qa_folder = event.qa_folder;
  if (event.total_sentences) msg.total_sentences = event.total_sentences;

  ctx.onMeta?.({
    qaFolder: event.qa_folder as string | undefined,
    totalSentences: event.total_sentences as number | undefined,
  });

  if (event.audio_url || event.audio_data) {
    ctx.onAudio?.({
      text: clean,
      audioUrl: event.audio_url as string | undefined,
      audioData: event.audio_data as string | undefined,
      audioFormat: (event.audio_format as string) || 'mp3',
      expressionUrl: event.expression_url as string | undefined,
    });
  }

  return true;
}
