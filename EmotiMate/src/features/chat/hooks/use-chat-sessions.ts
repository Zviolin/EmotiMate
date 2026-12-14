'use client';

import { useState, useCallback } from 'react';
import * as api from '../../../api';

export interface Session {
  session_id: string;
  created_at: string;
  updated_at: string;
  config_name: string;
  name: string;
  message_count?: number;
}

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
  loadSession: (id: string) => Promise<api.Session | null>;
  deleteSession: (id: string) => Promise<void>;
  startEditingSessionName: (id: string, name: string) => void;
  updateSessionName: (id: string) => Promise<void>;
  cancelEditing: () => void;
  setSessionId: (id: string) => void;
  setEditingSessionName: (name: string) => void;
}

export function useChatSessions({ log }: UseChatSessionsOptions): UseChatSessionsReturn {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [sessionId, setSessionId] = useState<string>('');
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editingSessionName, setEditingSessionName] = useState<string>('');

  const loadSessions = useCallback(async () => {
    try {
      const { list } = await api.listSessions();
      setSessions(list);
      log('会话列表加载完成', 'success');
    } catch (err) {
      log(`加载会话失败: ${err instanceof Error ? err.message : err}`, 'error');
    }
  }, [log]);

  const createNewSession = useCallback(async () => {
    try {
      const session = await api.createSession('', `新会话 ${sessions.length + 1}`);
      setSessionId(session.session_id);
      await loadSessions();
      log('新会话已创建', 'success');
      return session.session_id;
    } catch (err) {
      log(`创建会话失败: ${err instanceof Error ? err.message : err}`, 'error');
      return null;
    }
  }, [sessions.length, loadSessions, log]);

  const loadSession = useCallback(
    async (id: string) => {
      try {
        const session = await api.getSession(id);
        setSessionId(id);
        log(`会话 ${id.slice(0, 8)} 已加载`, 'success');
        return session;
      } catch (err) {
        log(`加载会话消息失败: ${err instanceof Error ? err.message : err}`, 'error');
        return null;
      }
    },
    [log],
  );

  const deleteSession = useCallback(
    async (id: string) => {
      try {
        await api.deleteSession(id);
        if (sessionId === id) setSessionId('');
        await loadSessions();
        log('会话已删除', 'success');
      } catch (err) {
        log(`删除会话失败: ${err instanceof Error ? err.message : err}`, 'error');
      }
    },
    [sessionId, loadSessions, log],
  );

  const startEditingSessionName = useCallback((id: string, name: string) => {
    setEditingSessionId(id);
    setEditingSessionName(name);
  }, []);

  const updateSessionName = useCallback(
    async (id: string) => {
      try {
        await api.renameSession(id, editingSessionName);
        setEditingSessionId(null);
        setEditingSessionName('');
        await loadSessions();
      } catch (err) {
        log(`更新会话名称失败: ${err instanceof Error ? err.message : err}`, 'error');
      }
    },
    [editingSessionName, loadSessions, log],
  );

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
