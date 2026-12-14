import { Save } from 'lucide-react';

export interface CameraTabProps {
  cameraEnabled: boolean;
  voiceInputEnabled: boolean;
  emotionDetectionEnabled: boolean;
  recognitionInterval: number;
  fdmThreadCount: number;
  onCameraEnabledChange: (v: boolean) => void;
  onVoiceInputEnabledChange: (v: boolean) => void;
  onEmotionDetectionEnabledChange: (v: boolean) => void;
  onRecognitionIntervalChange: (v: number) => void;
  onFdmThreadCountChange: (v: number) => void;
  onSave: () => void;
}

export function CameraTab({
  cameraEnabled,
  voiceInputEnabled,
  emotionDetectionEnabled,
  recognitionInterval,
  fdmThreadCount,
  onCameraEnabledChange,
  onVoiceInputEnabledChange,
  onEmotionDetectionEnabledChange,
  onRecognitionIntervalChange,
  onFdmThreadCountChange,
  onSave,
}: CameraTabProps) {
  return (
    <>
      <div className="settings-modal-section">
        <div className="settings-modal-section-title">基础设置</div>
        <div className="settings-option">
          <label className="settings-option-label">
            <input
              type="checkbox"
              checked={cameraEnabled}
              onChange={(e) => onCameraEnabledChange(e.target.checked)}
            />
            <span>启用相机</span>
          </label>
        </div>
        <div className="settings-option">
          <label className="settings-option-label">
            <input
              type="checkbox"
              checked={voiceInputEnabled}
              onChange={(e) => onVoiceInputEnabledChange(e.target.checked)}
            />
            <span>语音输入关联</span>
          </label>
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

      <div className="settings-modal-section">
        <div className="settings-modal-section-title">情感检测</div>
        <div className="settings-option">
          <label className="settings-option-label">
            <input
              type="checkbox"
              checked={emotionDetectionEnabled}
              onChange={(e) => onEmotionDetectionEnabledChange(e.target.checked)}
            />
            <span>启用情感检测</span>
          </label>
        </div>
        <div className="settings-form-group">
          <label className="settings-form-label">识别频率 (秒)</label>
          <div className="settings-option-control">
            <input
              type="range"
              min="0.5"
              max="5"
              step="0.5"
              value={recognitionInterval}
              onChange={(e) => onRecognitionIntervalChange(parseFloat(e.target.value))}
              style={{ width: '200px' }}
            />
            <span style={{ minWidth: '40px', textAlign: 'center' }}>{recognitionInterval}s</span>
          </div>
          <span className="settings-form-hint">
            设置情感检测和语音识别的执行频率，值越小响应越快但消耗资源更多
          </span>
        </div>
      </div>

      <div className="settings-modal-section">
        <div className="settings-modal-section-title">性能设置</div>
        <div className="settings-form-group">
          <label className="settings-form-label">视频分辨率</label>
          <select className="settings-select">
            <option value="640x480">640x480 (推荐)</option>
            <option value="1280x720">1280x720 (高清)</option>
            <option value="1920x1080">1920x1080 (全高清)</option>
          </select>
        </div>
        <div className="settings-form-group">
          <label className="settings-form-label">FDM 线程数</label>
          <div className="settings-option-control">
            <input
              type="range"
              min="1"
              max="8"
              value={fdmThreadCount}
              onChange={(e) => onFdmThreadCountChange(parseInt(e.target.value))}
              style={{ width: '200px' }}
            />
            <span style={{ minWidth: '40px', textAlign: 'center' }}>{fdmThreadCount}</span>
          </div>
          <span className="settings-form-hint">
            设置文件数据管理的线程数，根据设备性能调整，默认为 1
          </span>
        </div>
      </div>

      <div className="settings-modal-section">
        <div className="settings-modal-section-title">位置说明</div>
        <div className="settings-form-group">
          <div className="settings-option-control">
            <span style={{ fontSize: 13, color: '#666' }}>默认位置：屏幕上方中间</span>
          </div>
          <span className="settings-form-hint">
            相机窗口支持自由拖动调整，可在界面上移动到任意位置，仅在语音输入时显示
          </span>
        </div>
      </div>
    </>
  );
}
