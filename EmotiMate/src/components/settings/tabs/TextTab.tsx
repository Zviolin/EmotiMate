import { Save } from 'lucide-react';

export interface TextTabProps {
  maxResponseLength: number;
  textOutputSpeed: number;
  enableVoice: boolean;
  onMaxResponseLengthChange: (v: number) => void;
  onTextOutputSpeedChange: (v: number) => void;
  onEnableVoiceChange: (v: boolean) => void;
  onSave: () => void;
}

export function TextTab({
  maxResponseLength,
  textOutputSpeed,
  enableVoice,
  onMaxResponseLengthChange,
  onTextOutputSpeedChange,
  onEnableVoiceChange,
  onSave,
}: TextTabProps) {
  return (
    <>
      <div className="settings-modal-section">
        <div className="settings-modal-section-title">回复长度</div>
        <div className="settings-form-group">
          <label className="settings-form-label">最大回复字数：{maxResponseLength}字</label>
          <div className="settings-option-control">
            <input
              type="range"
              min="50"
              max="500"
              step="10"
              value={maxResponseLength}
              onChange={(e) => onMaxResponseLengthChange(parseInt(e.target.value))}
              style={{ width: '200px' }}
            />
            <span style={{ minWidth: '40px', textAlign: 'center' }}>{maxResponseLength}字</span>
          </div>
          <span className="settings-form-hint">设置 AI 回复的最大长度，避免过长回复</span>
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
        <div className="settings-modal-section-title">输出效果</div>
        <div className="settings-form-group">
          <label className="settings-form-label">文字输出速度：{textOutputSpeed}ms/字</label>
          <div className="settings-option-control">
            <input
              type="range"
              min="20"
              max="300"
              step="10"
              value={textOutputSpeed}
              onChange={(e) => onTextOutputSpeedChange(parseInt(e.target.value))}
              style={{ width: '200px' }}
            />
            <span style={{ minWidth: '40px', textAlign: 'center' }}>{textOutputSpeed}ms</span>
          </div>
          <span className="settings-form-hint">设置逐字输出的速度，值越小越快</span>
        </div>
        <div className="settings-option">
          <label className="settings-option-label">
            <input
              type="checkbox"
              checked={enableVoice}
              onChange={(e) => onEnableVoiceChange(e.target.checked)}
            />
            <span>启用语音功能</span>
          </label>
        </div>
      </div>

      <div className="settings-modal-section">
        <div className="settings-modal-section-title">输出格式</div>
        <div className="settings-form-group">
          <div className="settings-option-control">
            <span style={{ fontSize: 13, color: '#666' }}>纯口语化表达</span>
          </div>
          <span className="settings-form-hint">AI 回复将采用口语化表达方式，不含特殊格式和表格</span>
        </div>
      </div>
    </>
  );
}
