import { Save } from 'lucide-react';

export interface FileOption {
  name: string;
}

export interface ModelTabProps {
  idleActionFile: string;
  idleAnimationFile: string;
  idleActionFiles: FileOption[];
  idleAnimationFiles: FileOption[];
  onIdleActionFileChange: (v: string) => void;
  onIdleAnimationFileChange: (v: string) => void;
  onSave: () => void;
}

export function ModelTab({
  idleActionFile,
  idleAnimationFile,
  idleActionFiles,
  idleAnimationFiles,
  onIdleActionFileChange,
  onIdleAnimationFileChange,
  onSave,
}: ModelTabProps) {
  return (
    <>
      <div className="settings-modal-section">
        <div className="settings-modal-section-title">待机动画</div>
        <div className="settings-form-group">
          <label className="settings-form-label">骨骼基础设置</label>
          <select
            className="settings-form-select"
            value={idleActionFile}
            onChange={(e) => onIdleActionFileChange(e.target.value)}
          >
            <option value="">不使用</option>
            {idleActionFiles.map((file) => (
              <option key={file.name} value={file.name}>
                {file.name}
              </option>
            ))}
          </select>
          <span className="settings-form-hint">角色的基础骨骼方向和姿态</span>
        </div>
        <div className="settings-form-group">
          <label className="settings-form-label">待机动画</label>
          <select
            className="settings-form-select"
            value={idleAnimationFile}
            onChange={(e) => onIdleAnimationFileChange(e.target.value)}
          >
            <option value="">不使用</option>
            {idleAnimationFiles.map((file) => (
              <option key={file.name} value={file.name}>
                {file.name}
              </option>
            ))}
          </select>
          <span className="settings-form-hint">角色的待机循环动画</span>
        </div>
        <div style={{ marginTop: 16 }}>
          <button
            onClick={onSave}
            style={{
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
            }}
          >
            <Save size={16} />
            保存配置
          </button>
        </div>
      </div>
    </>
  );
}
