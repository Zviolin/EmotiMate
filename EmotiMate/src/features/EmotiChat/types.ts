export interface VRMFile {
  name: string;
  path: string;
}

export interface LogEntry {
  time: string;
  message: string;
  type: 'info' | 'error' | 'success' | 'warn';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  time: string;
}
