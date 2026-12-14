import { Save } from 'lucide-react';

export interface VoiceTabProps {
  asrInterval: number;
  chunksToAccumulate: number;
  asrLanguage: string;
  voiceInputEnabled: boolean;
  ttsVoice: string;
  ttsSpeed: number;
  ttsPitch: number;
  volume: number;
  autoPlay: boolean;
  emotionEnabled: boolean;
  emotionInterval: number;
  onAsrIntervalChange: (v: number) => void;
  onChunksChange: (v: number) => void;
  onAsrLanguageChange: (v: string) => void;
  onVoiceInputChange: (v: boolean) => void;
  onTtsVoiceChange: (v: string) => void;
  onTtsSpeedChange: (v: number) => void;
  onTtsPitchChange: (v: number) => void;
  onVolumeChange: (v: number) => void;
  onAutoPlayChange: (v: boolean) => void;
  onEmotionEnabledChange: (v: boolean) => void;
  onEmotionIntervalChange: (v: number) => void;
  onSaveVoice: () => void;
  onSaveTts: () => void;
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

const VOICES = [
  { id: 'female-young', title: '女声 - 青春', desc: '清新甜美的年轻女声' },
  { id: 'female-mature', title: '女声 - 成熟', desc: '温柔知性的成熟女声' },
  { id: 'male-young', title: '男声 - 青春', desc: '活力十足的年轻男声' },
  { id: 'male-mature', title: '男声 - 成熟', desc: '沉稳厚重的成熟男声' },
];

export function VoiceTab(props: VoiceTabProps) {
  return (
    <>
      <div className="settings-modal-section">
        <div className="settings-modal-section-title">语音识别 (ASR)</div>
        <div className="settings-form-group">
          <label className="settings-form-label">识别间隔时间</label>
          <select
            className="settings-select"
            value={props.asrInterval}
            onChange={(e) => props.onAsrIntervalChange(parseInt(e.target.value))}
          >
            <option value="1000">1 秒</option>
            <option value="2000">2 秒</option>
            <option value="3000">3 秒</option>
            <option value="5000">5 秒</option>
          </select>
          <span className="settings-form-hint">控制语音识别的时间间隔</span>
        </div>
        <div className="settings-form-group">
          <label className="settings-form-label">累积块数</label>
          <select
            className="settings-select"
            value={props.chunksToAccumulate}
            onChange={(e) => props.onChunksChange(parseInt(e.target.value))}
          >
            <option value="1">1 块（实时）</option>
            <option value="2">2 块</option>
            <option value="4">4 块</option>
            <option value="8">8 块</option>
          </select>
          <span className="settings-form-hint">每累积多少个音频块后返回一次识别结果</span>
        </div>
        <div className="settings-form-group">
          <label className="settings-form-label">识别语言</label>
          <select
            className="settings-select"
            value={props.asrLanguage}
            onChange={(e) => props.onAsrLanguageChange(e.target.value)}
          >
            <option value="zh-CN">中文</option>
            <option value="en-US">English</option>
            <option value="ja-JP">日本語</option>
          </select>
        </div>
        <div className="settings-option">
          <label className="settings-option-label">
            <input
              type="checkbox"
              checked={props.voiceInputEnabled}
              onChange={(e) => props.onVoiceInputChange(e.target.checked)}
            />
            <span>启用语音输入</span>
          </label>
        </div>
        <div style={{ marginTop: 16 }}>
          <button onClick={props.onSaveVoice} style={PRIMARY_BTN}>
            <Save size={16} />
            保存配置
          </button>
        </div>
      </div>

      <div className="settings-modal-section">
        <div className="settings-modal-section-title">语音合成</div>
        <div className="settings-form-group">
          <label className="settings-form-label">音色选择</label>
          <div className="voice-options">
            {VOICES.map((v) => (
              <div
                key={v.id}
                className={`voice-option ${props.ttsVoice === v.id ? 'selected' : ''}`}
                onClick={() => props.onTtsVoiceChange(v.id)}
              >
                <div className="voice-option-title">{v.title}</div>
                <div className="voice-option-desc">{v.desc}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="settings-form-group">
          <label className="settings-form-label">语速</label>
          <div className="settings-option-control">
            <input
              type="range"
              min="0.5"
              max="2"
              step="0.1"
              value={props.ttsSpeed}
              onChange={(e) => props.onTtsSpeedChange(parseFloat(e.target.value))}
            />
            <span style={{ marginLeft: 12, fontSize: 13, color: '#666' }}>{props.ttsSpeed}x</span>
          </div>
        </div>
        <div className="settings-form-group">
          <label className="settings-form-label">音调</label>
          <div className="settings-option-control">
            <input
              type="range"
              min="0.5"
              max="2"
              step="0.1"
              value={props.ttsPitch}
              onChange={(e) => props.onTtsPitchChange(parseFloat(e.target.value))}
            />
            <span style={{ marginLeft: 12, fontSize: 13, color: '#666' }}>{props.ttsPitch}x</span>
          </div>
        </div>
        <div className="settings-form-group">
          <label className="settings-form-label">音量</label>
          <div className="settings-option-control">
            <input
              type="range"
              min="0"
              max="100"
              step="1"
              value={props.volume}
              onChange={(e) => props.onVolumeChange(Number(e.target.value))}
            />
            <span style={{ marginLeft: 12, fontSize: 13, color: '#666' }}>{props.volume}%</span>
          </div>
        </div>
        <div className="settings-option">
          <label className="settings-option-label">
            <input
              type="checkbox"
              checked={props.autoPlay}
              onChange={(e) => props.onAutoPlayChange(e.target.checked)}
            />
            <span>自动播放音频</span>
          </label>
        </div>
        <div style={{ marginTop: 16 }}>
          <button onClick={props.onSaveTts} style={PRIMARY_BTN}>
            <Save size={16} />
            保存 TTS 设置
          </button>
        </div>
      </div>

      <div className="settings-modal-section">
        <div className="settings-modal-section-title">情感检测</div>
        <div className="settings-option">
          <label className="settings-option-label">
            <input
              type="checkbox"
              checked={props.emotionEnabled}
              onChange={(e) => props.onEmotionEnabledChange(e.target.checked)}
            />
            <span>启用情感检测</span>
          </label>
        </div>
        <div className="settings-form-group">
          <label className="settings-form-label">检测频率</label>
          <select
            className="settings-select"
            value={props.emotionInterval}
            onChange={(e) => props.onEmotionIntervalChange(Number(e.target.value))}
          >
            <option value="1">每 1 秒</option>
            <option value="2">每 2 秒</option>
            <option value="3">每 3 秒</option>
            <option value="5">每 5 秒</option>
          </select>
        </div>
        <span className="settings-form-hint">开启后将在语音对话时检测用户表情</span>
      </div>
    </>
  );
}
