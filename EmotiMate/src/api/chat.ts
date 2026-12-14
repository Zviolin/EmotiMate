/** 对话 API。 */
import { request, stream, type SSEEvent } from './client';
import type { ChatResult, Session } from './types';

export function sendChat(
  message: string,
  sessionId?: string,
  configName?: string,
): Promise<ChatResult> {
  return request<ChatResult>('/api/chat', {
    method: 'POST',
    body: JSON.stringify({ message, session_id: sessionId, config_name: configName }),
  });
}

export function sendChatStream(
  message: string,
  sessionId: string | undefined,
  onEvent: (event: SSEEvent) => void,
  configName?: string,
  signal?: AbortSignal,
): Promise<void> {
  return stream('/api/chat/stream', { message, session_id: sessionId, config_name: configName }, onEvent, signal);
}

export function listSessions(): Promise<{ list: Session[] }> {
  return request<{ list: Session[] }>('/api/sessions');
}

export function createSession(configName = '', name = ''): Promise<Session> {
  return request<Session>('/api/sessions', {
    method: 'POST',
    body: JSON.stringify({ config_name: configName, name }),
  });
}

export function getSession(sessionId: string): Promise<Session> {
  return request<Session>(`/api/sessions/${sessionId}`);
}

export function deleteSession(sessionId: string): Promise<null> {
  return request<null>(`/api/sessions/${sessionId}`, { method: 'DELETE' });
}

export function renameSession(sessionId: string, name: string): Promise<Session> {
  return request<Session>(`/api/sessions/${sessionId}`, {
    method: 'PATCH',
    body: JSON.stringify({ name }),
  });
}

export function rollbackSession(sessionId: string): Promise<Session> {
  return request<Session>('/api/sessions/rollback', {
    method: 'POST',
    body: JSON.stringify({ session_id: sessionId }),
  });
}

export function deleteMessage(sessionId: string, qaId: string): Promise<Session> {
  return request<Session>('/api/sessions/delete-message', {
    method: 'POST',
    body: JSON.stringify({ session_id: sessionId, qa_id: qaId }),
  });
}
