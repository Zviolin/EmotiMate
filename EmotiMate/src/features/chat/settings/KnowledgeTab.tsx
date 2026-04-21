'use client';

import { useState, useEffect } from 'react';
import { KnowledgeFile, RAGStatus, LogType } from '../types';
import { BookOpen, RefreshCw, Upload, Trash2, Search, File, Loader2 } from 'lucide-react';
import { api } from '../hooks/use-chat-api';

interface KnowledgeTabProps {
  apiBase: string;
  log: (msg: string, type?: LogType) => void;
  ragEnabled?: boolean;
  onRagEnabledChange?: (enabled: boolean) => void;
}

export function KnowledgeTab({ apiBase, log, ragEnabled, onRagEnabledChange }: KnowledgeTabProps) {
  const [status, setStatus] = useState<RAGStatus | null>(null);
  const [files, setFiles] = useState<KnowledgeFile[]>([]);
  const [filteredFiles, setFilteredFiles] = useState<KnowledgeFile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);
  const [selectedFile, setSelectedFile] = useState<KnowledgeFile | null>(null);
  const [showUploadArea, setShowUploadArea] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    loadStatus();
    loadFiles();
  }, []);

  useEffect(() => {
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      setFilteredFiles(files.filter(f => f.name.toLowerCase().includes(query)));
    } else {
      setFilteredFiles(files);
    }
  }, [searchQuery, files]);

  const loadStatus = async () => {
    try {
      const res = await fetch(`${apiBase}/api/rag/status`);
      const data = await res.json();
      if (data.success !== false) {
        setStatus(data);
      }
    } catch (err) {
      log(`加载知识库状态失败: ${err}`, 'error');
    }
  };

  const loadFiles = async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`${apiBase}/api/rag/list`);
      const data = await res.json();
      if (data.success) {
        setFiles(data.files || []);
        setFilteredFiles(data.files || []);
      }
    } catch (err) {
      log(`加载知识库文件列表失败: ${err}`, 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleFileUpload = async (file: File) => {
    if (!file.name.endsWith('.md')) {
      log('请上传 .md 格式文件', 'error');
      return;
    }

    setUploading(true);
    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await fetch(`${apiBase}/api/rag/upload`, {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();

      if (data.success) {
        log(`文件 "${file.name}" 上传成功`, 'success');
        loadFiles();
        loadStatus();
        setShowUploadArea(false);
      } else {
        log(`上传失败: ${data.error || '未知错误'}`, 'error');
      }
    } catch (err) {
      log(`上传失败: ${err}`, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteFile = async (filename: string) => {
    if (!confirm(`确定要删除文件 "${filename}" 吗？`)) return;

    try {
      const data = await api.deleteKnowledgeFile(filename);

      if (data.success) {
        log(`文件 "${filename}" 已删除`, 'success');
        loadFiles();
        loadStatus();
        if (selectedFile?.name === filename) {
          setSelectedFile(null);
        }
      } else {
        log(`删除失败: ${data.error}`, 'error');
      }
    } catch (err) {
      log(`删除失败: ${err}`, 'error');
    }
  };

  const handleRebuildIndex = async () => {
    setRebuilding(true);
    log('正在重建索引...', 'process');

    try {
      const data = await api.rebuildKnowledgeIndex();

      if (data.success) {
        log('索引重建成功', 'success');
        loadStatus();
      } else {
        log(`重建失败: ${data.error || '未知错误'}`, 'error');
      }
    } catch (err) {
      log(`重建失败: ${err}`, 'error');
    } finally {
      setRebuilding(false);
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) handleFileUpload(file);
  };

  return (
    <>
      <div className="settings-header">
        <h3 className="settings-header-title">
          <BookOpen size={20} />
          知识库管理
        </h3>
      </div>

      <div className="settings-body">
        <label className="kb-toggle">
          <input
            type="checkbox"
            checked={ragEnabled}
            onChange={(e) => onRagEnabledChange?.(e.target.checked)}
          />
          <span className="kb-toggle-slider" />
          <span className="kb-toggle-label">启用 RAG 知识库增强</span>
        </label>

        <div className="kb-stats-grid">
          <div className="kb-stat-card">
            <div className={`kb-stat-icon ${status?.is_loaded ? 'active' : ''}`}>
              <BookOpen size={18} />
            </div>
            <div>
              <div className="kb-stat-value">{status?.is_loaded ? '已加载' : '未加载'}</div>
              <div className="kb-stat-label">知识库状态</div>
            </div>
          </div>
          <div className="kb-stat-card">
            <div className="kb-stat-icon">
              <File size={18} />
            </div>
            <div>
              <div className="kb-stat-value">{status?.knowledge_chunks_count ?? 0}</div>
              <div className="kb-stat-label">知识块数</div>
            </div>
          </div>
          <div className="kb-stat-card">
            <div className="kb-stat-icon">
              <Search size={18} />
            </div>
            <div>
              <div className="kb-stat-value">{status?.index_keywords_count ?? 0}</div>
              <div className="kb-stat-label">索引关键词</div>
            </div>
          </div>
          <div className="kb-stat-card">
            <div className="kb-stat-icon">
              <File size={18} />
            </div>
            <div>
              <div className="kb-stat-value">{files.length}</div>
              <div className="kb-stat-label">文件数</div>
            </div>
          </div>
        </div>

        <button
          className="kb-rebuild-btn"
          onClick={handleRebuildIndex}
          disabled={rebuilding}
        >
          {rebuilding ? (
            <>
              <Loader2 size={18} className="kb-spin" />
              重建中...
            </>
          ) : (
            <>
              <RefreshCw size={18} />
              重建知识库索引
            </>
          )}
        </button>

        <div className="kb-search">
          <input
            type="text"
            className="kb-search-input"
            placeholder="搜索文件..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <button
            className="kb-rebuild-btn"
            style={{ width: 'auto', marginBottom: 0, padding: '10px 16px' }}
            onClick={() => setShowUploadArea(!showUploadArea)}
          >
            <Upload size={16} />
            上传
          </button>
        </div>

        {showUploadArea && (
          <div
            className="kb-upload-area"
            onDrop={handleDrop}
            onDragOver={(e) => e.preventDefault()}
            onClick={() => {
              const input = document.createElement('input');
              input.type = 'file';
              input.accept = '.md';
              input.onchange = (e) => {
                const file = (e.target as HTMLInputElement).files?.[0];
                if (file) handleFileUpload(file);
              };
              input.click();
            }}
          >
            <div className="kb-upload-icon">
              <Upload size={24} />
            </div>
            <div className="kb-upload-text">
              {uploading ? '上传中...' : '点击或拖拽上传 .md 文件'}
            </div>
            <div className="kb-upload-hint">支持 Markdown 格式</div>
          </div>
        )}

        {isLoading ? (
          <div className="kb-empty">
            <div className="kb-empty-icon">
              <Loader2 size={32} />
            </div>
            <div className="kb-empty-text">加载中...</div>
          </div>
        ) : filteredFiles.length === 0 ? (
          <div className="kb-empty">
            <div className="kb-empty-icon">
              <File size={32} />
            </div>
            <div className="kb-empty-text">暂无文件</div>
          </div>
        ) : (
          <div className="kb-file-list">
            {filteredFiles.map((file) => (
              <div
                key={file.name}
                className={`kb-file-item ${selectedFile?.name === file.name ? 'selected' : ''}`}
                onClick={() => setSelectedFile(file)}
              >
                <div className="kb-file-icon">
                  <File size={20} />
                </div>
                <div className="kb-file-info">
                  <div className="kb-file-name">{file.name}</div>
                  <div className="kb-file-size">{formatFileSize(file.size)}</div>
                </div>
                <button
                  className="kb-file-delete"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteFile(file.name);
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
