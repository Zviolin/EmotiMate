'use client';

import { useState, useCallback, useRef } from 'react';
import * as api from '../../../api';
import { useAudioPlayer } from '../../../hooks/useAudioPlayer';
import { ChatMessage } from '../types';

export interface UseChatApiOptions {
  sessionId: string;
  activeConfig: string;
  ragEnabled: boolean;
  log: (msg: string, type?: 'info' | 'error' | 'success' | 'process') => void;
}

export interface UseChatApiReturn {
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  isLoading: boolean;
  sendMessage: (text: string) => Promise<void>;
}

export function useChatApi({
  sessionId,
  activeConfig,
  ragEnabled,
  log,
}: UseChatApiOptions): UseChatApiReturn {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const { play } = useAudioPlayer();
  const abortRef = useRef<AbortController | null>(null);

  const sendMessage = useCallback(
    async (text: string) => {
      if (!text.trim() || isLoading) return;

      const now = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
      const userMessage: ChatMessage = {
        id: Date.now().toString(),
        role: 'user',
        content: text.trim(),
        time: now,
      };
      const assistantId = (Date.now() + 1).toString();
      const assistantMessage: ChatMessage = {
        id: assistantId,
        role: 'assistant',
        content: '',
        time: now,
      };

      setMessages((prev) => [...prev, userMessage, assistantMessage]);
      setIsLoading(true);
      log('发送消息中...', 'process');

      const controller = new AbortController();
      abortRef.current = controller;
      let fullContent = '';

      try {
        await api.sendChatStream(
          text.trim(),
          sessionId || undefined,
          (event) => {
            if (event.type === 'text_chunk' && typeof event.content === 'string') {
              fullContent += event.content;
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, content: fullContent } : m)),
              );
            } else if (event.type === 'sentence' && typeof event.audio_url === 'string') {
              play(`${api.BASE_URL}${event.audio_url}`);
            } else if (event.type === 'error') {
              log(`服务端错误: ${String(event.message ?? '')}`, 'error');
            }
          },
          activeConfig || undefined,
          controller.signal,
        );
        log('消息发送成功', 'success');
      } catch (err) {
        if (controller.signal.aborted) return;
        const message = err instanceof Error ? err.message : String(err);
        log(`发送消息失败: ${message}`, 'error');
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId && !m.content ? { ...m, content: '抱歉，发生了错误，请重试。' } : m,
          ),
        );
      } finally {
        setIsLoading(false);
        abortRef.current = null;
      }
    },
    [sessionId, activeConfig, ragEnabled, isLoading, log, play],
  );

  return { messages, setMessages, isLoading, sendMessage };
}

interface KnowledgeOpResult {
  success: boolean;
  error?: string;
}

/** 知识库管理接口（走统一 API 层）。 */
export const knowledgeApi = {
  deleteFile: async (filename: string): Promise<KnowledgeOpResult> => {
    await api.request('/api/rag/reload', {
      method: 'POST',
      body: JSON.stringify({ filename }),
    });
    return { success: true };
  },
  rebuildIndex: async (): Promise<KnowledgeOpResult> => {
    await api.request('/api/rag/reload', { method: 'POST' });
    return { success: true };
  },
  uploadFile: (file: File) => api.upload<unknown>('/api/rag/upload', file, 'file'),
  listFiles: () => api.request<{ chunk_count: number; keyword_count: number }>('/api/rag/status'),
  getContent: (filename: string) =>
    api.request<{ context: string }>('/api/rag/retrieve', {
      method: 'POST',
      body: JSON.stringify({ query: filename }),
    }),
};
