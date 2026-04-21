'use client';

import { useState, useCallback, useEffect } from 'react';
import { Box, Upload, Eye, X, Loader2 } from 'lucide-react';

interface VRMModel {
  id: string;
  name: string;
  thumbnail?: string;
  path: string;
}

interface ModelTabProps {
  apiBase: string;
  onModelSelect?: (model: VRMModel) => void;
  onModelUpload?: (file: File) => void;
}

export function ModelTab({ apiBase, onModelSelect, onModelUpload: _onModelUpload }: ModelTabProps) {
  const [models, setModels] = useState<VRMModel[]>([]);
  const [selectedModel, setSelectedModel] = useState<VRMModel | null>(null);
  const [previewModel, setPreviewModel] = useState<VRMModel | null>(null);
  const [isLoadingModels, setIsLoadingModels] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [responseSpeed, setResponseSpeed] = useState('normal'); // 速度配置：slow, normal, fast

  const loadModels = useCallback(async () => {
    setIsLoadingModels(true);
    try {
      const res = await fetch(`${apiBase}/api/vrm/models`);
      if (res.ok) {
        const data = await res.json();
        setModels(data.files || []);
      }
    } catch {
      setModels([]);
    } finally {
      setIsLoadingModels(false);
    }
  }, [apiBase]);

  useEffect(() => {
    loadModels();
  }, [loadModels]);

  const handleModelSelect = useCallback((model: VRMModel) => {
    setSelectedModel(model);
    if (onModelSelect) {
      onModelSelect(model);
    }
  }, [onModelSelect]);

  const handleModelPreview = useCallback((model: VRMModel) => {
    setPreviewModel(model);
  }, []);

  const handleUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch(`${apiBase}/api/vrm/upload`, {
        method: 'POST',
        body: formData,
      });

      if (res.ok) {
        loadModels();
      }
    } catch {
      console.error('Upload failed');
    } finally {
      setIsUploading(false);
    }
  }, [apiBase, loadModels]);

  return (
    <>
      <div className="settings-header">
        <h3 className="settings-header-title">
          <Box size={20} />
          模型配置
        </h3>
      </div>

      <div className="settings-body">
        {/* 速度配置部分 */}
        <div className="model-tab-section">
          <div className="model-tab-title">响应速度配置</div>
          <div className="speed-config-container">
            <div className="speed-config-label">
              <span className="speed-label-text">回答速度</span>
              <span className="speed-label-hint">影响流式输出的速度</span>
            </div>
            <div className="speed-options">
              <div
                className={`speed-option ${responseSpeed === 'slow' ? 'selected' : ''}`}
                onClick={() => setResponseSpeed('slow')}
              >
                <span className="speed-option-icon">🐢</span>
                <span className="speed-option-text">慢速</span>
                <span className="speed-option-desc">细致阅读</span>
              </div>
              <div
                className={`speed-option ${responseSpeed === 'normal' ? 'selected' : ''}`}
                onClick={() => setResponseSpeed('normal')}
              >
                <span className="speed-option-icon">🐱</span>
                <span className="speed-option-text">正常</span>
                <span className="speed-option-desc">平衡体验</span>
              </div>
              <div
                className={`speed-option ${responseSpeed === 'fast' ? 'selected' : ''}`}
                onClick={() => setResponseSpeed('fast')}
              >
                <span className="speed-option-icon">🚀</span>
                <span className="speed-option-text">快速</span>
                <span className="speed-option-desc">高效回复</span>
              </div>
            </div>
          </div>
        </div>

        <div className="model-tab-section">
          <div className="model-tab-upload">
            <label className="model-upload-area">
              <input
                type="file"
                accept=".vrm"
                onChange={handleUpload}
                style={{ display: 'none' }}
                disabled={isUploading}
              />
              {isUploading ? (
                <>
                  <Loader2 size={32} className="model-upload-spinner" />
                  <div className="model-upload-text">上传中...</div>
                </>
              ) : (
                <>
                  <Upload size={32} />
                  <div className="model-upload-text">点击上传 VRM 模型</div>
                  <div className="model-upload-hint">支持 .vrm 格式文件</div>
                </>
              )}
            </label>
          </div>
        </div>

        <div className="model-tab-section">
          <div className="model-tab-title">选择模型</div>
          {isLoadingModels ? (
            <div className="model-tab-loading">
              <Loader2 size={24} className="model-upload-spinner" />
              <span>加载中...</span>
            </div>
          ) : models.length === 0 ? (
            <div className="model-tab-empty">
              <Box size={48} strokeWidth={1} />
              <p>暂无可用模型</p>
              <p className="model-tab-empty-hint">请上传 VRM 模型</p>
            </div>
          ) : (
            <div className="model-tab-grid">
              {models.map((model) => (
                <div
                  key={model.id}
                  className={`model-tab-card ${selectedModel?.id === model.id ? 'selected' : ''}`}
                  onClick={() => handleModelSelect(model)}
                >
                  <div className="model-tab-thumbnail">
                    {model.thumbnail ? (
                      <img src={model.thumbnail} alt={model.name} />
                    ) : (
                      <Box size={32} />
                    )}
                  </div>
                  <div className="model-tab-name">{model.name}</div>
                  <button
                    className="model-tab-preview-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleModelPreview(model);
                    }}
                    title="预览"
                  >
                    <Eye size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {previewModel && (
        <div className="model-preview-overlay" onClick={() => setPreviewModel(null)}>
          <div className="model-preview-container" onClick={(e) => e.stopPropagation()}>
            <div className="model-preview-header">
              <span className="model-preview-title">{previewModel.name}</span>
              <button className="model-preview-close" onClick={() => setPreviewModel(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="model-preview-viewer">
              <div className="model-preview-placeholder">
                <Box size={64} strokeWidth={1} />
                <span>3D 模型预览区域</span>
                <span className="model-preview-hint">拖拽旋转 · 滚轮缩放</span>
              </div>
            </div>
            <div className="model-preview-footer">
              <button
                className="model-preview-btn secondary"
                onClick={() => setPreviewModel(null)}
              >
                取消
              </button>
              <button
                className="model-preview-btn primary"
                onClick={() => {
                  handleModelSelect(previewModel);
                  setPreviewModel(null);
                }}
              >
                使用此模型
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        .model-tab-section {
          margin-bottom: 28px;
        }

        /* 速度配置样式 */
        .speed-config-container {
          margin-bottom: 28px;
        }

        .speed-config-label {
          display: flex;
          flex-direction: column;
          margin-bottom: 16px;
        }

        .speed-label-text {
          font-size: 14px;
          font-weight: 600;
          color: #333;
        }

        .speed-label-hint {
          font-size: 12px;
          color: #999;
          margin-top: 4px;
        }

        .speed-options {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 12px;
        }

        .speed-option {
          background: #fff;
          border: 2px solid rgba(230, 126, 34, 0.15);
          border-radius: 12px;
          padding: 16px 12px;
          cursor: pointer;
          transition: all 0.25s ease;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 6px;
        }

        .speed-option:hover {
          border-color: rgba(230, 126, 34, 0.4);
          background: rgba(230, 126, 34, 0.02);
        }

        .speed-option.selected {
          border-color: #e67e22;
          background: linear-gradient(135deg, rgba(230, 126, 34, 0.08) 0%, rgba(243, 156, 18, 0.08) 100%);
        }

        .speed-option-icon {
          font-size: 24px;
        }

        .speed-option-text {
          font-size: 14px;
          font-weight: 600;
          color: #333;
        }

        .speed-option-desc {
          font-size: 11px;
          color: #999;
        }

        .model-tab-title {
          font-size: 14px;
          font-weight: 600;
          color: #333;
          margin-bottom: 16px;
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .model-tab-upload {
          margin-bottom: 24px;
        }

        .model-upload-area {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 32px;
          border: 2px dashed rgba(230, 126, 34, 0.2);
          border-radius: 16px;
          background: rgba(230, 126, 34, 0.02);
          cursor: pointer;
          transition: all 0.2s;
        }

        .model-upload-area:hover {
          border-color: rgba(230, 126, 34, 0.4);
          background: rgba(230, 126, 34, 0.05);
        }

        .model-upload-area svg {
          color: rgba(230, 126, 34, 0.4);
          margin-bottom: 12px;
        }

        .model-upload-text {
          font-size: 14px;
          color: #666;
          margin-bottom: 4px;
        }

        .model-upload-hint {
          font-size: 12px;
          color: #999;
        }

        .model-upload-spinner {
          animation: spin 1s linear infinite;
        }

        @keyframes spin {
          to { transform: rotate(360deg); }
        }

        .model-tab-loading {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 12px;
          padding: 40px;
          color: #666;
        }

        .model-tab-empty {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 48px;
          color: rgba(0, 0, 0, 0.3);
        }

        .model-tab-empty svg {
          margin-bottom: 16px;
        }

        .model-tab-empty p {
          font-size: 14px;
          margin: 0;
        }

        .model-tab-empty-hint {
          font-size: 12px !important;
          color: #999 !important;
          margin-top: 4px !important;
        }

        .model-tab-grid {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 16px;
        }

        .model-tab-card {
          background: #fff;
          border: 1px solid rgba(230, 126, 34, 0.1);
          border-radius: 12px;
          padding: 12px;
          cursor: pointer;
          transition: all 0.25s ease;
          position: relative;
        }

        .model-tab-card:hover {
          border-color: rgba(230, 126, 34, 0.3);
          transform: translateY(-2px);
          box-shadow: 0 4px 16px rgba(230, 126, 34, 0.15);
        }

        .model-tab-card.selected {
          border-color: #e67e22;
          background: linear-gradient(135deg, rgba(230, 126, 34, 0.05) 0%, rgba(243, 156, 18, 0.05) 100%);
        }

        .model-tab-card.selected::before {
          content: '';
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 3px;
          background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
          border-radius: 12px 12px 0 0;
        }

        .model-tab-thumbnail {
          width: 100%;
          aspect-ratio: 1;
          background: linear-gradient(135deg, #f5f5f5 0%, #ebebeb 100%);
          border-radius: 8px;
          display: flex;
          align-items: center;
          justify-content: center;
          margin-bottom: 10px;
          overflow: hidden;
        }

        .model-tab-thumbnail img {
          width: 100%;
          height: 100%;
          object-fit: cover;
        }

        .model-tab-thumbnail svg {
          color: rgba(230, 126, 34, 0.4);
        }

        .model-tab-name {
          font-size: 13px;
          font-weight: 500;
          color: #333;
          text-align: center;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .model-tab-preview-btn {
          position: absolute;
          top: 8px;
          right: 8px;
          width: 28px;
          height: 28px;
          border-radius: 6px;
          background: rgba(255, 255, 255, 0.9);
          border: 1px solid rgba(230, 126, 34, 0.15);
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          color: #666;
          transition: all 0.2s;
          opacity: 0;
        }

        .model-tab-card:hover .model-tab-preview-btn {
          opacity: 1;
        }

        .model-tab-preview-btn:hover {
          background: #e67e22;
          border-color: transparent;
          color: #fff;
        }

        .model-preview-overlay {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: rgba(0, 0, 0, 0.7);
          backdrop-filter: blur(12px);
          z-index: 2000;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          animation: fadeIn 0.2s ease;
        }

        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }

        .model-preview-container {
          width: 420px;
          height: 480px;
          background: #fff;
          border-radius: 20px;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          animation: scaleIn 0.3s cubic-bezier(0.4, 0, 0.2, 1);
        }

        @keyframes scaleIn {
          from { opacity: 0; transform: scale(0.9); }
          to { opacity: 1; transform: scale(1); }
        }

        .model-preview-header {
          padding: 16px 20px;
          border-bottom: 1px solid rgba(230, 126, 34, 0.08);
          display: flex;
          justify-content: space-between;
          align-items: center;
        }

        .model-preview-title {
          font-size: 15px;
          font-weight: 600;
          color: #333;
        }

        .model-preview-close {
          width: 32px;
          height: 32px;
          border-radius: 8px;
          background: transparent;
          border: none;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          color: #999;
          transition: all 0.2s;
        }

        .model-preview-close:hover {
          background: rgba(0, 0, 0, 0.05);
          color: #666;
        }

        .model-preview-viewer {
          flex: 1;
          background: linear-gradient(135deg, #fafafa 0%, #f0f0f0 100%);
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          position: relative;
        }

        .model-preview-placeholder {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 12px;
          color: rgba(0, 0, 0, 0.3);
        }

        .model-preview-placeholder svg {
          color: rgba(230, 126, 34, 0.3);
        }

        .model-preview-hint {
          font-size: 12px;
          color: #999;
        }

        .model-preview-footer {
          padding: 16px 20px;
          border-top: 1px solid rgba(230, 126, 34, 0.08);
          display: flex;
          gap: 12px;
        }

        .model-preview-btn {
          flex: 1;
          padding: 12px;
          border-radius: 10px;
          font-size: 14px;
          font-weight: 500;
          cursor: pointer;
          transition: all 0.2s;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          border: none;
        }

        .model-preview-btn.primary {
          background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
          color: #fff;
        }

        .model-preview-btn.primary:hover {
          transform: scale(1.02);
          box-shadow: 0 4px 16px rgba(230, 126, 34, 0.3);
        }

        .model-preview-btn.secondary {
          background: #fff;
          color: #666;
          border: 1px solid #ddd;
        }

        .model-preview-btn.secondary:hover {
          border-color: #e67e22;
          color: #e67e22;
        }
      `}</style>
    </>
  );
}