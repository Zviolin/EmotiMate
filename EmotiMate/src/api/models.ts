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
