export interface LLMConfig {
  name: string;
  api_key: string;
  base_url: string;
  model: string;
  temperature: number;
  max_tokens: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  time: string;
}

export interface HistoryItem {
  preview: string;
  messages: ChatMessage[];
}

export interface KnowledgeFile {
  name: string;
  path: string;
  size: number;
}

export interface RAGStatus {
  is_loaded: boolean;
  knowledge_chunks_count: number;
  index_keywords_count: number;
}

export interface Session {
  session_id: string;
  created_at: string;
  updated_at: string;
  config_name: string;
  message_count: number;
  preview?: string;
  name?: string;
}

export interface DebugLog {
  time: string;
  msg: string;
  type: 'info' | 'error' | 'success' | 'process';
}

export type LogType = 'info' | 'error' | 'success' | 'process';



export interface ChatInputProps {
  inputText: string;
  voiceInputText: string;
  isRecording: boolean;
  isLoading: boolean;
  isStreaming: boolean;
  audioLevels: number[];
  onInputChange: (text: string) => void;
  onVoiceInputChange: (text: string) => void;
  onVoiceToggle: () => void;
  onSendMessage: () => void;
  onStreamMessage: () => void;
}
