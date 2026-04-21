'use client';

import { useState, useCallback } from 'react';
import { ChatMessage } from '../types';
import { useAudioPlayer } from '../../../hooks/useAudioPlayer';

const API_BASE = 'http://127.0.0.1:8081';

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

  const sendMessage = useCallback(async (text: string) => {
    if (!text.trim() || isLoading) return;

    const userMessage: ChatMessage = {
      id: Date.now().toString(),
      role: 'user',
      content: text.trim(),
      time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMessage]);
    setIsLoading(true);
    log('发送消息中...', 'process');

    try {
      const res = await fetch(`${API_BASE}/api/chat/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text.trim(),
          session_id: sessionId || undefined,
          config_name: activeConfig || undefined,
          use_rag: ragEnabled,
        }),
      });

      if (!res.ok) throw new Error('请求失败');

      const reader = res.body?.getReader();
      if (!reader) throw new Error('无法读取响应流');

      const assistantMessage: ChatMessage = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: '',
        time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, assistantMessage]);

      const decoder = new TextDecoder();
      let fullContent = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split('\n');

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6);
            if (data === '[DONE]') continue;
            try {
              const parsed = JSON.parse(data);
              if (parsed.content) {
                fullContent += parsed.content;
                setMessages((prev) =>
                  prev.map((msg) =>
                    msg.id === assistantMessage.id
                      ? { ...msg, content: fullContent }
                      : msg
                  )
                );
              }
              if (parsed.audio_url) {
                play(`${API_BASE}${parsed.audio_url}`);
              }
            } catch {}
          }
        }
      }

      log('消息发送成功', 'success');
    } catch (err) {
      log(`发送消息失败: ${err}`, 'error');
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === (messages[messages.length - 1]?.id)
            ? { ...msg, content: '抱歉，发生了错误，请重试。' }
            : msg
        )
      );
    } finally {
      setIsLoading(false);
    }
  }, [sessionId, activeConfig, ragEnabled, isLoading, log, messages]);

  return {
    messages,
    setMessages,
    isLoading,
    sendMessage,
  };
}

export const api = {
  async deleteKnowledgeFile(filename: string) {
    const res = await fetch(`${API_BASE}/api/rag/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename }),
    });
    return res.json();
  },

  async rebuildKnowledgeIndex() {
    const res = await fetch(`${API_BASE}/api/rag/rebuild`, { method: 'POST' });
    return res.json();
  },

  async uploadFile(file: File) {
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch(`${API_BASE}/api/rag/upload`, {
      method: 'POST',
      body: formData,
    });
    return res.json();
  },

  async listFiles() {
    const res = await fetch(`${API_BASE}/api/rag/list`);
    return res.json();
  },

  async getKnowledgeContent(filename: string) {
    const res = await fetch(`${API_BASE}/api/rag/content`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename }),
    });
    return res.json();
  },
};
