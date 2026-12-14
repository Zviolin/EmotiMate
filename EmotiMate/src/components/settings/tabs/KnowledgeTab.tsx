import { Save, Upload, Trash2 } from 'lucide-react';

export interface RAGFile {
  name: string;
  size: number;
  type: string;
}

export interface KnowledgeTabProps {
  ragEnabled: boolean;
  similarityThreshold: number;
  maxRetrievedChunks: number;
  ragFiles: RAGFile[];
  onRagEnabledChange: (v: boolean) => void;
  onSimilarityThresholdChange: (v: number) => void;
  onMaxRetrievedChunksChange: (v: number) => void;
  onUploadFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onDeleteFile: (name: string) => void;
  onSave: () => void;
}

const PRIMARY_BTN = {
  padding: '10px 20px',
  background: 'linear-gradient(135deg, #e67e22 0%, #f39c12 100%)',
  color: '#fff',
  border: 'none',
  borderRadius: 10,
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  fontSize: 14,
  fontWeight: 500,
} as const;

export function KnowledgeTab({
  ragEnabled,
  similarityThreshold,
  maxRetrievedChunks,
  ragFiles,
  onRagEnabledChange,
  onSimilarityThresholdChange,
  onMaxRetrievedChunksChange,
  onUploadFile,
  onDeleteFile,
  onSave,
}: KnowledgeTabProps) {
  return (
    <>
      <div className="settings-modal-section">
        <div className="settings-modal-section-title">知识库设置</div>
        <div className="settings-option">
          <label className="settings-option-label">
            <input
              type="checkbox"
              checked={ragEnabled}
              onChange={(e) => onRagEnabledChange(e.target.checked)}
            />
            <span>启用 RAG 增强</span>
          </label>
        </div>
        <div className="settings-form-group">
          <label className="settings-form-label">相似度阈值</label>
          <div className="settings-option-control">
            <input
              type="range"
              min="0"
              max="1"
              step="0.1"
              value={similarityThreshold}
              onChange={(e) => onSimilarityThresholdChange(parseFloat(e.target.value))}
            />
            <span style={{ marginLeft: 12, fontSize: 13, color: '#666' }}>
              {similarityThreshold.toFixed(1)}
            </span>
          </div>
          <span className="settings-form-hint">控制知识检索的匹配精度，值越高匹配越严格</span>
        </div>
        <div className="settings-form-group">
          <label className="settings-form-label">最大检索数量</label>
          <div className="settings-option-control">
            <select
              className="settings-select"
              value={maxRetrievedChunks}
              onChange={(e) => onMaxRetrievedChunksChange(parseInt(e.target.value))}
            >
              <option value="3">3 条</option>
              <option value="5">5 条</option>
              <option value="10">10 条</option>
            </select>
          </div>
        </div>
        <div style={{ marginTop: 16 }}>
          <button onClick={onSave} style={PRIMARY_BTN}>
            <Save size={16} />
            保存配置
          </button>
        </div>
      </div>

      <div className="settings-modal-section">
        <div
          className="settings-modal-section-title"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <span>知识库文件</span>
          <label
            style={{
              padding: '8px 16px',
              background: 'linear-gradient(135deg, #e67e22 0%, #f39c12 100%)',
              color: '#fff',
              borderRadius: 8,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 13,
            }}
          >
            <Upload size={14} />
            上传文档
            <input type="file" accept=".md" onChange={onUploadFile} style={{ display: 'none' }} />
          </label>
        </div>
        <p style={{ fontSize: 12, color: '#999', marginBottom: 12 }}>支持上传 Markdown(.md) 格式文档</p>

        {ragFiles.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 24, color: '#999' }}>暂无文件</div>
        ) : (
          <div className="knowledge-file-list">
            {ragFiles.map((file) => (
              <div key={file.name} className="knowledge-file-item">
                <div className="knowledge-file-icon">
                  <svg
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                    <line x1="16" y1="13" x2="8" y2="13" />
                    <line x1="16" y1="17" x2="8" y2="17" />
                    <polyline points="10 9 9 9 8 9" />
                  </svg>
                </div>
                <div className="knowledge-file-info">
                  <div className="knowledge-file-name">{file.name}</div>
                  <div className="knowledge-file-meta">
                    <span className="knowledge-file-size">{(file.size / 1024).toFixed(2)} KB</span>
                    <span className="knowledge-file-type">{file.type.toUpperCase()}</span>
                  </div>
                </div>
                <button
                  onClick={() => onDeleteFile(file.name)}
                  style={{
                    padding: 8,
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    color: '#e74c3c',
                    borderRadius: 6,
                    transition: 'background 0.2s',
                  }}
                  title="删除"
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
