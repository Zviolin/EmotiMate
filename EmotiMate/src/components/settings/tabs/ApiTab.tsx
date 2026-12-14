import { Plus } from 'lucide-react';
import type { LLMConfig } from '../../../features/chat/types';

export interface NewLLMConfig {
  name: string;
  api_key: string;
  base_url: string;
  model: string;
  temperature: number;
  max_tokens: number;
  timeout: number;
}

export interface ApiTabProps {
  llmConfigs: LLMConfig[];
  llmActiveConfig: string;
  isAddingLLM: boolean;
  newLLMConfig: NewLLMConfig;
  apiUrl: string;
  apiKey: string;
  connectionStatus: 'connected' | 'disconnected';
  onIsAddingChange: (v: boolean) => void;
  onNewConfigChange: (v: NewLLMConfig) => void;
  onAdd: () => void;
  onDelete: (name: string) => void;
  onSetActive: (name: string) => void;
  onApiUrlChange: (v: string) => void;
  onApiKeyChange: (v: string) => void;
}

const EMPTY_CONFIG: NewLLMConfig = {
  name: '',
  api_key: '',
  base_url: 'https://api.minimax.chat/v1',
  model: 'MiniMax-M2.7',
  temperature: 0.7,
  max_tokens: 1000,
  timeout: 30,
};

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

export function ApiTab({
  llmConfigs,
  llmActiveConfig,
  isAddingLLM,
  newLLMConfig,
  apiUrl,
  apiKey,
  connectionStatus,
  onIsAddingChange,
  onNewConfigChange,
  onAdd,
  onDelete,
  onSetActive,
  onApiUrlChange,
  onApiKeyChange,
}: ApiTabProps) {
  return (
    <>
      <div className="settings-modal-section">
        <div className="settings-modal-section-title">LLM API 配置</div>

        {!isAddingLLM ? (
          <button onClick={() => onIsAddingChange(true)} style={{ ...PRIMARY_BTN, marginBottom: 16 }}>
            <Plus size={16} />
            添加配置
          </button>
        ) : (
          <div style={{ padding: 20, background: '#f8f9fa', borderRadius: 12, marginBottom: 16 }}>
            <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 12 }}>添加新配置</div>
            <div className="settings-form-group">
              <label className="settings-form-label">配置名称</label>
              <input
                type="text"
                className="settings-form-input"
                value={newLLMConfig.name}
                onChange={(e) => onNewConfigChange({ ...newLLMConfig, name: e.target.value })}
                placeholder="例如：qianfan"
              />
            </div>
            <div className="settings-form-group">
              <label className="settings-form-label">API Key</label>
              <input
                type="password"
                className="settings-form-input"
                value={newLLMConfig.api_key}
                onChange={(e) => onNewConfigChange({ ...newLLMConfig, api_key: e.target.value })}
                placeholder="sk-..."
              />
            </div>
            <div className="settings-form-group">
              <label className="settings-form-label">Base URL</label>
              <input
                type="text"
                className="settings-form-input"
                value={newLLMConfig.base_url}
                onChange={(e) => onNewConfigChange({ ...newLLMConfig, base_url: e.target.value })}
                placeholder="https://qianfan.baidubce.com/v2/tokenplan/personal"
              />
            </div>
            <div className="settings-form-group">
              <label className="settings-form-label">模型</label>
              <select
                className="settings-form-select"
                value={newLLMConfig.model}
                onChange={(e) => onNewConfigChange({ ...newLLMConfig, model: e.target.value })}
              >
                <option value="deepseek-v4.1-flash-1017">deepseek-v4.1-flash-1017</option>
                <option value="MiniMax-M2.7">MiniMax-M2.7</option>
                <option value="MiniMax-M2.5">MiniMax-M2.5</option>
              </select>
            </div>
            <div style={{ display: 'flex', gap: 12, marginTop: 16 }}>
              <button
                onClick={onAdd}
                style={{
                  padding: '8px 16px',
                  background: 'linear-gradient(135deg, #e67e22 0%, #f39c12 100%)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 8,
                  cursor: 'pointer',
                  fontSize: 14,
                }}
              >
                保存
              </button>
              <button
                onClick={() => {
                  onIsAddingChange(false);
                  onNewConfigChange(EMPTY_CONFIG);
                }}
                style={{
                  padding: '8px 16px',
                  background: '#95a5a6',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 8,
                  cursor: 'pointer',
                  fontSize: 14,
                }}
              >
                取消
              </button>
            </div>
          </div>
        )}

        <div style={{ display: 'grid', gap: 12 }}>
          {llmConfigs.map((config) => (
            <div
              key={config.name}
              style={{
                padding: 16,
                background: config.name === llmActiveConfig ? 'rgba(230, 126, 34, 0.05)' : '#f8f9fa',
                border: config.name === llmActiveConfig ? '2px solid #e67e22' : '2px solid transparent',
                borderRadius: 12,
                transition: 'all 0.2s',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 8,
                }}
              >
                <div style={{ fontSize: 15, fontWeight: 600, color: '#333' }}>{config.name}</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {config.name !== llmActiveConfig && (
                    <button
                      onClick={() => onSetActive(config.name)}
                      style={{
                        padding: '6px 12px',
                        background: '#27ae60',
                        color: '#fff',
                        border: 'none',
                        borderRadius: 6,
                        cursor: 'pointer',
                        fontSize: 12,
                      }}
                    >
                      设为当前
                    </button>
                  )}
                  <button
                    onClick={() => onDelete(config.name)}
                    style={{
                      padding: '6px 12px',
                      background: '#e74c3c',
                      color: '#fff',
                      border: 'none',
                      borderRadius: 6,
                      cursor: 'pointer',
                      fontSize: 12,
                    }}
                  >
                    删除
                  </button>
                </div>
              </div>
              <div style={{ fontSize: 13, color: '#666', marginBottom: 4 }}>模型：{config.model}</div>
              <div style={{ fontSize: 13, color: '#666' }}>URL: {config.base_url}</div>
              {config.name === llmActiveConfig && (
                <div style={{ marginTop: 8, fontSize: 12, color: '#27ae60', fontWeight: 500 }}>
                  ✓ 当前活动配置
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="settings-modal-section">
        <div className="settings-modal-section-title">连接设置</div>
        <div className="settings-form-group">
          <label className="settings-form-label">API Base URL</label>
          <input
            type="text"
            className="settings-form-input"
            value={apiUrl}
            onChange={(e) => onApiUrlChange(e.target.value)}
            placeholder="http://127.0.0.1:8081"
          />
          <span className="settings-form-hint">后端 API 服务地址</span>
        </div>
        <div className="settings-form-group">
          <label className="settings-form-label">API Key</label>
          <input
            type="password"
            className="settings-form-input"
            value={apiKey}
            onChange={(e) => onApiKeyChange(e.target.value)}
            placeholder="sk-..."
          />
          <span className="settings-form-hint">用于身份验证的密钥</span>
        </div>
      </div>

      <div className="settings-modal-section">
        <div className="settings-modal-section-title">连接状态</div>
        <div className="settings-status">
          <span className={`status-dot ${connectionStatus}`}></span>
          <span>{connectionStatus === 'connected' ? '已连接' : '未连接'}</span>
        </div>
      </div>
    </>
  );
}
