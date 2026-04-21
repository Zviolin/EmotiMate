'use client';

import { useState, useCallback, useEffect } from 'react';
import { MessageSquare, Box, Plus, Loader2, X, Settings, Grid, List, Trash2, CheckCircle2 } from 'lucide-react';
import { DeleteConfirmModal } from '../modals/DeleteConfirmModal';

interface Session {
  session_id: string;
  name?: string;
  preview?: string;
  updated_at: string;
}

interface SidebarProps {
  collapsed?: boolean;
  onToggle?: () => void;
  onOpenSettings?: () => void;
  onNewChat?: () => void;
  onSelectSession?: (sessionId: string) => void;
  onSessionCreated?: (sessionId: string) => void;
  onDeleteSession?: (sessionId: string) => void;
  apiBase?: string;
  vrmFiles?: { name: string; path: string }[];
  selectedVRM?: string | null;
  onVRMSelect?: (path: string) => void;
}

type TabType = 'chat' | 'model';

export function Sidebar({ collapsed = true, onToggle, onOpenSettings, onNewChat, onSelectSession, onSessionCreated, onDeleteSession, apiBase = 'http://127.0.0.1:8081', vrmFiles, selectedVRM, onVRMSelect }: SidebarProps) {
  const [isOpen, setIsOpen] = useState(!collapsed);
  const [activeTab, setActiveTab] = useState<TabType>('chat');
  const [modelViewMode, setModelViewMode] = useState<'grid' | 'list'>('grid');
  const [sessions, setSessions] = useState<Session[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteSuccess, setDeleteSuccess] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [sessionToDelete, setSessionToDelete] = useState<string | null>(null);

  useEffect(() => {
    setIsOpen(!collapsed);
  }, [collapsed]);

  const loadSessions = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`${apiBase}/api/chat/sessions`);
      const data = await res.json();
      setSessions(data.sessions || []);
    } catch (err) {
      console.error('加载会话失败:', err);
    } finally {
      setIsLoading(false);
    }
  }, [apiBase]);

  useEffect(() => {
    if (isOpen && activeTab === 'chat') {
      loadSessions();
    }
  }, [isOpen, activeTab, loadSessions]);

  useEffect(() => {
    if (onSessionCreated) {
      loadSessions();
    }
  }, [onSessionCreated, loadSessions]);

  const handleUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      await fetch(`${apiBase}/api/vrm/upload`, { method: 'POST', body: formData });
    } catch { console.error('Upload failed'); }
    finally { setIsUploading(false); }
  }, [apiBase]);

  const toggleSidebar = useCallback(() => {
    const newState = !isOpen;
    setIsOpen(newState);
    onToggle?.();
  }, [isOpen, onToggle]);

  const formatTime = (time: string): string => {
    try {
      const d = new Date(time);
      const now = new Date();
      const diff = now.getTime() - d.getTime();
      if (diff < 60000) return '刚刚';
      if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`;
      if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`;
      if (diff < 604800000) return `${Math.floor(diff / 86400000)}天前`;
      return d.toLocaleDateString('zh-CN');
    } catch { return time; }
  };

  const handleDeleteSession = useCallback((e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation();
    setSessionToDelete(sessionId);
    setDeleteModalOpen(true);
  }, []);

  const createNewSession = useCallback(async () => {
    try {
      const res = await fetch(`${apiBase}/api/chat/sessions/new`, { method: 'POST' });
      const data = await res.json();
      if (data.session && data.session.session_id) {
        onSessionCreated?.(data.session.session_id);
        onSelectSession?.(data.session.session_id);
      }
    } catch (err) {
      console.error('创建新会话失败:', err);
    }
  }, [apiBase, onSessionCreated, onSelectSession]);

  const confirmDeleteSession = useCallback(async () => {
    if (!sessionToDelete) return;
    setIsDeleting(true);
    setDeleteSuccess(false);
    try {
      await fetch(`${apiBase}/api/session/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionToDelete })
      });
      onDeleteSession?.(sessionToDelete);
      await loadSessions();
      setDeleteSuccess(true);
      setTimeout(() => {
        createNewSession();
      }, 600);
    } catch (err) {
      console.error('删除会话失败:', err);
    } finally {
      setDeleteModalOpen(false);
      setSessionToDelete(null);
      setTimeout(() => {
        setIsDeleting(false);
        setDeleteSuccess(false);
      }, 1200);
    }
  }, [apiBase, onDeleteSession, sessionToDelete, loadSessions, createNewSession]);

  const tabLabels: Record<TabType, string> = {
    chat: '聊天',
    model: '模型',
  };

  return (
    <>
      <style>{`
        .sidebar-panel {
          position: fixed;
          left: ${isOpen ? '0' : '-380px'};
          top: 0;
          bottom: 0;
          width: 380px;
          background: #fff;
          border-right: 1px solid rgba(0, 0, 0, 0.06);
          border-radius: 0 16px 16px 0;
          display: flex;
          z-index: 180;
          transition: left 0.35s cubic-bezier(0.4, 0, 0.2, 1);
          box-shadow: 4px 0 30px rgba(0, 0, 0, 0.15);
        }

        .sidebar-nav {
          width: 56px;
          height: 100%;
          background: #fafafa;
          border-right: 1px solid rgba(0, 0, 0, 0.04);
          display: flex;
          flex-direction: column;
          align-items: center;
          padding: 12px 0;
          gap: 4px;
        }

        .sidebar-nav-btn {
          width: 44px;
          height: 44px;
          border-radius: 12px;
          background: transparent;
          border: none;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          color: #666;
          transition: all 0.2s;
          position: relative;
        }

        .sidebar-nav-btn:hover {
          background: rgba(0, 0, 0, 0.05);
          color: #e67e22;
        }

        .sidebar-nav-btn.active {
          background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
          color: #fff;
        }

        .sidebar-nav-btn .nav-tooltip {
          position: absolute;
          left: 100%;
          top: 50%;
          transform: translateY(-50%);
          background: rgba(0, 0, 0, 0.8);
          color: #fff;
          padding: 6px 10px;
          border-radius: 6px;
          font-size: 12px;
          white-space: nowrap;
          opacity: 0;
          pointer-events: none;
          transition: opacity 0.2s;
          margin-left: 8px;
        }

        .sidebar-nav-btn:hover .nav-tooltip {
          opacity: 1;
        }

        .sidebar-nav-spacer {
          flex: 1;
        }

        .sidebar-content {
          flex: 1;
          height: 100%;
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }

        .sidebar-content-header {
          padding: 16px 20px;
          border-bottom: 1px solid rgba(0, 0, 0, 0.04);
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
        }

        .sidebar-header-title {
          font-size: 16px;
          font-weight: 600;
          color: #1a1a1a;
        }

        .sidebar-header-close-btn {
          width: 32px;
          height: 32px;
          border-radius: 8px;
          background: transparent;
          border: none;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          color: #666;
          transition: all 0.2s;
        }

        .sidebar-header-close-btn:hover {
          background: rgba(0, 0, 0, 0.05);
          color: #e67e22;
        }

        .sidebar-content-body {
          flex: 1;
          overflow-y: auto;
          overflow-x: hidden;
          padding: 16px 16px;
        }

        .sidebar-new-chat-btn {
          width: 100%;
          padding: 12px 16px;
          background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
          border: none;
          border-radius: 12px;
          color: #fff;
          font-size: 14px;
          font-weight: 500;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          cursor: pointer;
          transition: all 0.3s;
          box-shadow: 0 4px 16px rgba(230, 126, 34, 0.3);
        }

        .sidebar-new-chat-btn:hover {
          transform: translateY(-2px);
          box-shadow: 0 6px 20px rgba(230, 126, 34, 0.4);
        }

        .sidebar-section-title {
          font-size: 12px;
          font-weight: 600;
          color: #999;
          text-transform: uppercase;
          letter-spacing: 0.5px;
          margin: 20px 0 12px;
        }

        .sidebar-empty {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 40px 20px;
          color: #999;
        }

        .sidebar-empty p {
          margin-top: 12px;
          font-size: 14px;
        }

        .sidebar-loading {
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 40px 20px;
        }

        .sidebar-session-item {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 12px;
          border-radius: 10px;
          cursor: pointer;
          transition: background 0.2s;
        }

        .sidebar-session-item:hover {
          background: rgba(0, 0, 0, 0.03);
        }

        .sidebar-session-icon {
          color: #999;
          flex-shrink: 0;
        }

        .sidebar-session-info {
          flex: 1;
          min-width: 0;
        }

        .sidebar-session-delete {
          opacity: 0;
          background: rgba(255, 255, 255, 0.9);
          border: 1px solid rgba(0, 0, 0, 0.08);
          border-radius: 8px;
          padding: 6px;
          cursor: pointer;
          color: #999;
          transition: all 0.2s ease;
          flex-shrink: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          min-width: 32px;
          min-height: 32px;
        }

        /* 桌面端：悬停时显示删除按钮 */
        @media (min-width: 769px) {
          .sidebar-session-item:hover .sidebar-session-delete {
            opacity: 1;
          }
        }

        /* 移动端：始终显示删除按钮 */
        @media (max-width: 768px) {
          .sidebar-session-delete {
            opacity: 0.85;
            background: #f5f5f5;
          }
        }

        .sidebar-session-delete:hover {
          background: #fee2e2;
          border-color: #ef4444;
          color: #ef4444;
          transform: scale(1.05);
        }

        .sidebar-session-delete:active {
          transform: scale(0.95);
        }

        .sidebar-session-name {
          font-size: 14px;
          color: #333;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .sidebar-session-time {
          font-size: 12px;
          color: #999;
          margin-top: 2px;
        }

        .sidebar-upload-area {
          border: 2px dashed #e0e0e0;
          border-radius: 12px;
          padding: 24px;
          text-align: center;
          margin-bottom: 16px;
        }

        .sidebar-upload-text {
          color: #999;
          font-size: 13px;
          margin-bottom: 12px;
        }

        .sidebar-upload-btn {
          display: inline-block;
          padding: 8px 16px;
          background: #f5f5f5;
          border-radius: 8px;
          font-size: 13px;
          color: #666;
          cursor: pointer;
        }

        .sidebar-upload-btn:hover {
          background: #eee;
        }

        .sidebar-file-list {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .sidebar-file-item {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 10px;
          background: #fafafa;
          border-radius: 8px;
        }

        .sidebar-file-icon {
          color: #999;
        }

        .sidebar-file-info {
          flex: 1;
        }

        .sidebar-file-name {
          font-size: 13px;
          color: #333;
        }

        .sidebar-file-size {
          font-size: 11px;
          color: #999;
        }

        .sidebar-model-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
          min-width: 0;
        }

        .sidebar-model-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 0 4px;
        }

        .sidebar-view-toggle {
          display: flex;
          gap: 4px;
          background: #f5f5f5;
          border-radius: 8px;
          padding: 2px;
        }

        .sidebar-view-btn {
          width: 28px;
          height: 28px;
          border-radius: 6px;
          background: transparent;
          border: none;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          color: #999;
          transition: all 0.2s;
        }

        .sidebar-view-btn:hover {
          color: #666;
        }

        .sidebar-view-btn.active {
          background: #fff;
          color: #e67e22;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
        }

        .sidebar-model-list {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .sidebar-model-list-item {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 8px 10px;
          background: #fafafa;
          border-radius: 8px;
          cursor: pointer;
          transition: all 0.2s;
          border: 2px solid transparent;
        }

        .sidebar-model-list-item:hover {
          background: #f0f0f0;
        }

        .sidebar-model-list-item.selected {
          border-color: #e74c3c;
          background: #fff;
        }

        .sidebar-model-list-thumb {
          width: 32px;
          height: 32px;
          border-radius: 6px;
          background: #fff;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .sidebar-model-list-thumb img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          border-radius: 6px;
        }

        .sidebar-model-list-name {
          font-size: 13px;
          color: #333;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .sidebar-model-card {
          background: #fafafa;
          border-radius: 12px;
          padding: 12px;
          cursor: pointer;
          transition: all 0.2s;
          border: 2px solid transparent;
          min-width: 0;
          overflow: hidden;
        }

        .sidebar-model-card:hover {
          background: #f0f0f0;
        }

        .sidebar-model-card.selected {
          border-color: #e74c3c;
        }

        .sidebar-model-thumb {
          width: 100%;
          aspect-ratio: 1;
          background: #fff;
          border-radius: 8px;
          display: flex;
          align-items: center;
          justify-content: center;
          margin-bottom: 8px;
        }

        .sidebar-model-thumb img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          border-radius: 8px;
        }

        .sidebar-model-name {
          font-size: 12px;
          color: #333;
          text-align: center;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        /* 删除成功动画 */
        .delete-success-toast {
          position: fixed;
          top: 100px;
          left: 50%;
          transform: translateX(-50%) translateY(-10px);
          background: #10b981;
          color: white;
          padding: 12px 20px;
          border-radius: 10px;
          display: flex;
          align-items: center;
          gap: 8px;
          box-shadow: 0 4px 20px rgba(16, 185, 129, 0.3);
          z-index: 200;
          opacity: 0;
          animation: fadeInUp 0.3s ease forwards;
        }

        @keyframes fadeInUp {
          to {
            opacity: 1;
            transform: translateX(-50%) translateY(0);
          }
        }

        /* 移动端优化 */
        @media (max-width: 768px) {
          .sidebar-panel {
            width: 100%;
            left: ${isOpen ? '0' : '-100%'};
          }

          .sidebar-session-item {
            padding: 14px 12px;
            gap: 10px;
          }

          .sidebar-session-name {
            font-size: 15px;
          }

          .sidebar-session-time {
            font-size: 12px;
          }

          .sidebar-nav {
            width: 64px;
          }

          .sidebar-nav-btn {
            width: 52px;
            height: 52px;
          }
        }
      `}</style>

      {deleteSuccess && (
        <div className="delete-success-toast">
          <CheckCircle2 size={18} />
          <span>会话已删除</span>
        </div>
      )}

      <div className="sidebar-panel">
        <div className="sidebar-nav">
          <button
            className={`sidebar-nav-btn ${activeTab === 'chat' ? 'active' : ''}`}
            onClick={() => setActiveTab('chat')}
          >
            <MessageSquare size={20} />
            <span className="nav-tooltip">聊天</span>
          </button>
          <button
            className={`sidebar-nav-btn ${activeTab === 'model' ? 'active' : ''}`}
            onClick={() => setActiveTab('model')}
          >
            <Box size={20} />
            <span className="nav-tooltip">模型</span>
          </button>
          <div className="sidebar-nav-spacer" />
          <button
            className="sidebar-nav-btn"
            onClick={onOpenSettings}
          >
            <Settings size={20} />
            <span className="nav-tooltip">设置</span>
          </button>
        </div>

        <div className="sidebar-content">
          <div className="sidebar-content-header">
            <span className="sidebar-header-title">{tabLabels[activeTab]}</span>
            <button
              className="sidebar-header-close-btn"
              onClick={toggleSidebar}
            >
              <X size={16} />
            </button>
          </div>

          <div className="sidebar-content-body">
            {activeTab === 'chat' && (
              <>
                <button className="sidebar-new-chat-btn" onClick={onNewChat}>
                  <Plus size={18} />
                  新建对话
                </button>
                <div className="sidebar-section-title">历史记录</div>
                {isLoading ? (
                  <div className="sidebar-loading">
                    <Loader2 size={24} className="animate-spin" />
                  </div>
                ) : sessions.length === 0 ? (
                  <div className="sidebar-empty">
                    <MessageSquare size={32} strokeWidth={1} />
                    <p>暂无历史对话</p>
                  </div>
                ) : (
                  sessions.map((session) => (
                    <div
                      key={session.session_id}
                      className="sidebar-session-item"
                      onClick={() => onSelectSession?.(session.session_id)}
                    >
                      <MessageSquare size={16} className="sidebar-session-icon" />
                      <div className="sidebar-session-info">
                        <div className="sidebar-session-name">{session.name || '新对话'}</div>
                        <div className="sidebar-session-time">{formatTime(session.updated_at)}</div>
                      </div>
                      <button
                        className="sidebar-session-delete"
                        onClick={(e) => handleDeleteSession(e, session.session_id)}
                        title="删除会话"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))
                )}
              </>
            )}

            {activeTab === 'model' && (
              <>
                <button
                  className="sidebar-new-chat-btn"
                  onClick={() => document.getElementById('vrm-upload-input')?.click()}
                >
                  {isUploading ? <Loader2 size={18} className="animate-spin" /> : <Plus size={18} />}
                  {isUploading ? '上传中...' : '上传VRM模型'}
                </button>
                <input
                  id="vrm-upload-input"
                  type="file"
                  accept=".vrm"
                  style={{ display: 'none' }}
                  onChange={handleUpload}
                />
                <div className="sidebar-model-header">
                  <div className="sidebar-section-title" style={{ margin: '16px 0 12px' }}>可用模型</div>
                  <div className="sidebar-view-toggle">
                    <button
                      className={`sidebar-view-btn ${modelViewMode === 'grid' ? 'active' : ''}`}
                      onClick={() => setModelViewMode('grid')}
                      title="网格视图"
                    >
                      <Grid size={16} />
                    </button>
                    <button
                      className={`sidebar-view-btn ${modelViewMode === 'list' ? 'active' : ''}`}
                      onClick={() => setModelViewMode('list')}
                      title="列表视图"
                    >
                      <List size={16} />
                    </button>
                  </div>
                </div>
                {!vrmFiles || vrmFiles.length === 0 ? (
                  <div className="sidebar-empty">
                    <Box size={32} strokeWidth={1} />
                    <p>暂无VRM模型</p>
                  </div>
                ) : modelViewMode === 'grid' ? (
                  <div className="sidebar-model-grid">
                    {vrmFiles && vrmFiles.map((model) => (
                      <div
                        key={model.path || model.name}
                        className={`sidebar-model-card ${selectedVRM === model.path ? 'selected' : ''}`}
                        onClick={() => onVRMSelect?.(model.path)}
                      >
                        <div className="sidebar-model-thumb">
                          <Box size={32} strokeWidth={1} color="#ccc" />
                        </div>
                        <div className="sidebar-model-name">{model.name}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="sidebar-model-list">
                    {vrmFiles && vrmFiles.map((model) => (
                      <div
                        key={model.path || model.name}
                        className={`sidebar-model-list-item ${selectedVRM === model.path ? 'selected' : ''}`}
                        onClick={() => onVRMSelect?.(model.path)}
                      >
                        <div className="sidebar-model-list-thumb">
                          <Box size={20} strokeWidth={1} color="#ccc" />
                        </div>
                        <div className="sidebar-model-list-name">{model.name}</div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <DeleteConfirmModal
        open={deleteModalOpen}
        title="删除会话"
        message="确定要删除这个会话吗？此操作无法撤销。"
        onConfirm={confirmDeleteSession}
        onCancel={() => {
          setDeleteModalOpen(false);
          setSessionToDelete(null);
        }}
        isLoading={isDeleting}
      />
    </>
  );
}
