/** API 类型定义。字段名与后端一致（snake_case，规范 08 §四）。 */

export interface Message {
  role: 'user' | 'assistant';
  content: string;
  index: number;
  id: string;
  qa_id: string;
}

export interface Session {
  session_id: string;
  created_at: string;
  updated_at: string;
  config_name: string;
  name: string;
  message_count?: number;
  messages?: Message[];
}

export interface ChatResult {
  session_id: string;
  response: string;
  message_count: number;
}

export interface LLMConfig {
  name: string;
  api_key: string;
  base_url: string;
  model: string;
  temperature: number;
  max_tokens: number;
  configured: boolean;
  active: boolean;
}

export interface TTSResult {
  audio_path: string;
  text: string;
  emotion: string;
  voice: string;
  duration: number;
}

export interface ASRResult {
  text: string;
  language: string | null;
  language_probability: number | null;
}

export interface FaceEmotion {
  dominant_emotion: string;
  confidence: number;
  emotions: Record<string, number>;
  region: Record<string, unknown>;
}

export interface VisionResult {
  face_count: number;
  processing_time_ms: number;
  emotions: FaceEmotion[];
}

export interface FDMResult {
  expression_url: string;
  frame_count: number;
  dimension: number;
  duration: number;
  fps: number;
}
