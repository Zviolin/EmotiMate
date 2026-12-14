/** 模型能力 API：TTS / ASR / Vision / FDM / RAG。 */
import { request, upload } from './client';
import type { ASRResult, FDMResult, TTSResult, VisionResult } from './types';

export const tts = {
  emotions: () => request<{ list: Record<string, unknown> }>('/api/tts/emotions'),
  voices: () => request<{ list: string[]; default: string }>('/api/tts/voices'),
  synthesize: (text: string, emotion = 'neutral', voice?: string) =>
    request<TTSResult>('/api/tts/synthesize', {
      method: 'POST',
      body: JSON.stringify({ text, emotion, voice }),
    }),
};

export const asr = {
  transcribe: (file: File) => upload<ASRResult>('/api/asr/transcribe', file),
  health: () => request<{ model_loaded: boolean }>('/api/asr/health'),
};

export const vision = {
  emotions: () => request<{ available: boolean; list: string[] }>('/api/vision/emotions'),
  analyze: (file: File) => upload<VisionResult>('/api/vision/analyze', file, 'image'),
  reset: () => request<null>('/api/vision/reset', { method: 'POST' }),
};

export const fdm = {
  health: () => request<{ model_available: boolean; dimension: number }>('/api/fdm/health'),
  fromAudio: (file: File) => upload<FDMResult>('/api/fdm/audio2expression/upload', file),
};

export const rag = {
  status: () => request<{ chunk_count: number; keyword_count: number }>('/api/rag/status'),
  retrieve: (query: string, topK = 2) =>
    request<{ context: string }>('/api/rag/retrieve', {
      method: 'POST',
      body: JSON.stringify({ query, top_k: topK }),
    }),
};

/** 流式 ASR 响应（兼容层返回扁平结构）。 */
export interface ASRStreamStart {
  success: boolean;
  session_id: string;
  status: string;
}
export interface ASRStreamChunk {
  success: boolean;
  status: string;
  text?: string;
  language?: string | null;
  language_probability?: number | null;
}

/** 流式 ASR：分片上传，服务端累积识别。 */
export const asrStream = {
  start: () => request<ASRStreamStart>('/api/asr/stream/start', { method: 'POST' }),
  audio: (sessionId: string, audioBase64: string) =>
    request<ASRStreamChunk>('/api/asr/stream/audio', {
      method: 'POST',
      body: JSON.stringify({ session_id: sessionId, audio: audioBase64 }),
    }),
  end: (sessionId: string) =>
    request<ASRStreamChunk>('/api/asr/stream/end', {
      method: 'POST',
      body: JSON.stringify({ session_id: sessionId }),
    }),
};

/** 实时情感 ASR 响应。 */
export interface RealtimeStart {
  success: boolean;
  session_id: string;
  config: {
    asr_interval_ms: number;
    skip_frames: number;
    emotion_summary_interval_ms: number;
  };
}
export interface RealtimeChunk {
  success: boolean;
  status: string;
  asr_result?: { text: string; language?: string | null; language_probability?: number | null };
}
export interface RealtimeHistory {
  success: boolean;
  text_history: string[];
  text: string;
}

/** 实时情感 ASR。 */
export const realtime = {
  start: () => request<RealtimeStart>('/api/realtime/start', { method: 'POST' }),
  audio: (sessionId: string, audioBase64: string, isFinal = false) =>
    request<RealtimeChunk>('/api/realtime/audio', {
      method: 'POST',
      body: JSON.stringify({ session_id: sessionId, audio: audioBase64, is_final: isFinal }),
    }),
  history: (sessionId: string) =>
    request<RealtimeHistory>('/api/realtime/history', {
      method: 'POST',
      body: JSON.stringify({ session_id: sessionId }),
    }),
  end: (sessionId: string) =>
    request<RealtimeHistory & { status: string }>('/api/realtime/end', {
      method: 'POST',
      body: JSON.stringify({ session_id: sessionId }),
    }),
};
