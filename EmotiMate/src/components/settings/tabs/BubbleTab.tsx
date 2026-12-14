import { Save } from 'lucide-react';

export interface BubbleTabProps {
  showUserBubble: boolean;
  showAssistantBubble: boolean;
  bubbleDuration: number;
  maxBubbleDuration: number;
  ttsThreadCount: number;
  onShowUserBubbleChange: (v: boolean) => void;
  onShowAssistantBubbleChange: (v: boolean) => void;
  onBubbleDurationChange: (v: number) => void;
  onMaxBubbleDurationChange: (v: number) => void;
  onTtsThreadCountChange: (v: number) => void;
  onSave: () => void;
}

export function BubbleTab({
  showUserBubble,
  showAssistantBubble,
  bubbleDuration,
  maxBubbleDuration,
  ttsThreadCount,
  onShowUserBubbleChange,
  onShowAssistantBubbleChange,
  onBubbleDurationChange,
  onMaxBubbleDurationChange,
  onTtsThreadCountChange,
  onSave,
}: BubbleTabProps) {
  return (
    <>
      <div className="settings-modal-section">
        <div className="settings-modal-section-title">气泡显示</div>
        <div className="settings-option">
          <label className="settings-option-label">
            <input
              type="checkbox"
              checked={showUserBubble}
              onChange={(e) => onShowUserBubbleChange(e.target.checked)}
            />
            <span>显示用户输入气泡</span>
          </label>
        </div>
        <div className="settings-option">
          <label className="settings-option-label">
            <input
              type="checkbox"
              checked={showAssistantBubble}
              onChange={(e) => onShowAssistantBubbleChange(e.target.checked)}
            />
            <span>显示模型输出气泡</span>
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
        <div className="settings-modal-section-title">气泡设置</div>
        <div className="settings-form-group">
          <label className="settings-form-label">气泡存在时间：{bubbleDuration}秒</label>
          <div className="settings-option-control">
            <input
              type="range"
              min="3"
              max="10"
              step="1"
              value={bubbleDuration}
              onChange={(e) => onBubbleDurationChange(Number(e.target.value))}
            />
            <span style={{ marginLeft: 12, fontSize: 13, color: '#666' }}>{bubbleDuration}秒</span>
          </div>
          <span className="settings-form-hint">范围：3-10 秒，默认 3 秒</span>
        </div>
        <div className="settings-form-group">
          <label className="settings-form-label">气泡最长显示时间：{maxBubbleDuration}秒</label>
          <div className="settings-option-control">
            <input
              type="range"
              min="5"
              max="30"
              step="1"
              value={maxBubbleDuration}
              onChange={(e) => onMaxBubbleDurationChange(Number(e.target.value))}
            />
            <span style={{ marginLeft: 12, fontSize: 13, color: '#666' }}>{maxBubbleDuration}秒</span>
          </div>
          <span className="settings-form-hint">范围：5-30 秒，默认 10 秒，气泡超过此时间将自动隐藏</span>
        </div>
      </div>

      <div className="settings-modal-section">
        <div className="settings-modal-section-title">TTS 线程数</div>
        <div className="settings-form-group">
          <label className="settings-form-label">处理线程数：{ttsThreadCount}</label>
          <div className="settings-option-control">
            <input
              type="range"
              min="1"
              max="4"
              step="1"
              value={ttsThreadCount}
              onChange={(e) => onTtsThreadCountChange(Number(e.target.value))}
            />
            <span style={{ marginLeft: 12, fontSize: 13, color: '#666' }}>{ttsThreadCount}线程</span>
          </div>
          <span className="settings-form-hint">范围：1-4，默认 1 线程</span>
        </div>
      </div>
    </>
  );
}
