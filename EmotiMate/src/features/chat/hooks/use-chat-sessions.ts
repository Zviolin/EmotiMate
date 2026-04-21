'use client';

import { useState, useCallback } from 'react';
import { Session } from '../types';

const API_BASE = 'http://127.0.0.1:8081';

export interface UseChatSessionsOptions {
  log: (msg: string, type?: 'info' | 'error' | 'success' | 'process') => void;
}

export interface UseChatSessionsReturn {
  sessions: Session[];
  sessionId: string;
  editingSessionId: string | null;
  editingSessionName: string;
  loadSessions: () => Promise<void>;
  createNewSession: () => Promise<string | null>;
  loadSession: (id: string) => Promise<Session | null>;
  deleteSession: (id: string) => Promise<void>;
  startEditingSessionName: (id: string, name: string) => void;
  updateSessionName: (id: string) => Promise<void>;
  cancelEditing: () => void;
  setSessionId: (id: string) => void;
  setEditingSessionName: (name: string) => void;
}

export function useChatSessions({
  log,
}: UseChatSessionsOptions): UseChatSessionsReturn {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [sessionId, setSessionId] = useState<string>('');
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editingSessionName, setEditingSessionName] = useState<string>('');

  const loadSessions = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/chat/sessions`);
      const data = await res.json();
      setSessions(data.sessions || []);
      log('会话列表加载完成', 'success');
    } catch (err) {
      log(`加载会话失败: ${err}`, 'error');
    }
  }, [log]);

  const createNewSession = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/chat/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: `新会话 ${sessions.length + 1}` }),
      });
      const data = await res.json();
      if (data.session_id) {
        setSessionId(data.session_id);
        loadSessions();
        log('新会话已创建', 'success');
        return data.session_id;
      }
    } catch (err) {
      log(`创建会话失败: ${err}`, 'error');
    }
    return null;
  }, [sessions.length, loadSessions, log]);

  const loadSession = useCallback(async (id: string) => {
    try {
      const res = await fetch(`${API_BASE}/api/chat/sessions/${id}/messages`);
      const data = await res.json();
      setSessionId(id);
      log(`会话 ${id} 已加载`, 'success');
      return data;
    } catch (err) {
      log(`加载会话消息失败: ${err}`, 'error');
      return null;
    }
  }, [log]);

  const deleteSession = useCallback(async (id: string) => {
    try {
      await fetch(`${API_BASE}/api/chat/sessions/${id}`, { method: 'DELETE' });
      if (sessionId === id) {
        setSessionId('');
      }
      loadSessions();
      log(`会话已删除`, 'success');
    } catch (err) {
      log(`删除会话失败: ${err}`, 'error');
    }
  }, [sessionId, loadSessions, log]);

  const startEditingSessionName = useCallback((id: string, name: string) => {
    setEditingSessionId(id);
    setEditingSessionName(name);
  }, []);

  const updateSessionName = useCallback(async (id: string) => {
    try {
      await fetch(`${API_BASE}/api/chat/sessions/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: editingSessionName }),
      });
      setEditingSessionId(null);
      setEditingSessionName('');
      loadSessions();
    } catch (err) {
      log(`更新会话名称失败: ${err}`, 'error');
    }
  }, [editingSessionName, loadSessions, log]);

  const cancelEditing = useCallback(() => {
    setEditingSessionId(null);
    setEditingSessionName('');
  }, []);

  return {
    sessions,
    sessionId,
    editingSessionId,
    editingSessionName,
    loadSessions,
    createNewSession,
    loadSession,
    deleteSession,
    startEditingSessionName,
    updateSessionName,
    cancelEditing,
    setSessionId,
    setEditingSessionName,
  };
}
