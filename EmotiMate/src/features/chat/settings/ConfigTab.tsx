'use client';

import { useState } from 'react';
import { LLMConfig, LogType } from '../types';
import { Key, Server, Settings, Loader2, Check } from 'lucide-react';

interface ConfigTabProps {
  apiBase: string;
  log: (msg: string, type?: LogType) => void;
  onConfigSave: () => void;
}

export function ConfigTab({ apiBase, log, onConfigSave }: ConfigTabProps) {
  const [configName, setConfigName] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('https://api.minimax.chat/v1');
  const [model, setModel] = useState('MiniMax-M2.7');
  const [customModel, setCustomModel] = useState('');
  const [temperature, setTemperature] = useState('0.7');
  const [maxTokens, setMaxTokens] = useState('1000');
  const [testStatus, setTestStatus] = useState<{ message: string; type: string } | null>(null);
  const [testedConfig, setTestedConfig] = useState<LLMConfig | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const handleTest = async () => {
    const finalModel = model === 'custom' ? customModel.trim() : model;
    const config: LLMConfig = {
      name: configName.trim(),
      api_key: apiKey.trim(),
      base_url: baseUrl.trim(),
      model: finalModel,
      temperature: parseFloat(temperature),
      max_tokens: parseInt(maxTokens),
    };

    if (!config.name || !config.api_key || !config.base_url || !config.model) {
      setTestStatus({ message: '请填写所有必填字段', type: 'error' });
      return;
    }

    setIsTesting(true);
    setTestStatus({ message: '正在测试连接...', type: 'testing' });

    try {
      const res = await fetch(`${apiBase}/api/llm/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });
      const data = await res.json();

      if (data.success) {
        setTestStatus({ message: `测试成功！${data.message || ''}`, type: 'success' });
        setTestedConfig(config);
      } else {
        setTestStatus({ message: `测试失败: ${data.error || '未知错误'}`, type: 'error' });
        setTestedConfig(null);
      }
    } catch (err) {
      setTestStatus({ message: `测试失败: ${err}`, type: 'error' });
      setTestedConfig(null);
    } finally {
      setIsTesting(false);
    }
  };

  const handleSave = async () => {
    if (!testedConfig) {
      setTestStatus({ message: '请先测试配置', type: 'error' });
      return;
    }

    setIsSaving(true);
    try {
      const res = await fetch(`${apiBase}/api/llm/configs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(testedConfig),
      });
      const data = await res.json();

      if (data.success) {
        log(`配置已保存: ${testedConfig.name}`, 'success');
        onConfigSave();
        setConfigName('');
        setApiKey('');
        setTestedConfig(null);
        setTestStatus(null);
      } else {
        setTestStatus({ message: `保存失败: ${data.error || '未知错误'}`, type: 'error' });
      }
    } catch (err) {
      setTestStatus({ message: `保存失败: ${err}`, type: 'error' });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <div className="settings-header">
        <h3 className="settings-header-title">
          <Settings size={20} />
          LLM 配置
        </h3>
      </div>

      <div className="settings-body">
        <div className="config-form">
          <div className="config-form-group">
            <label className="config-form-label">配置名称</label>
            <input
              type="text"
              className="config-form-input"
              placeholder="例如：MiniMax-1"
              value={configName}
              onChange={(e) => setConfigName(e.target.value)}
            />
          </div>

          <div className="config-form-group">
            <label className="config-form-label">
              <Key size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} />
              API Key
            </label>
            <input
              type="password"
              className="config-form-input"
              placeholder="输入你的 API Key"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
            />
          </div>

          <div className="config-form-group">
            <label className="config-form-label">
              <Server size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} />
              Base URL
            </label>
            <input
              type="text"
              className="config-form-input"
              placeholder="https://api.minimax.chat/v1"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
            />
          </div>

          <div className="config-form-row">
            <div className="config-form-group">
              <label className="config-form-label">模型</label>
              <select
                className="config-form-select"
                value={model}
                onChange={(e) => setModel(e.target.value)}
              >
                <option value="MiniMax-M2.7">MiniMax-M2.7</option>
                <option value="MiniMax-M2">MiniMax-M2</option>
                <option value="custom">自定义...</option>
              </select>
            </div>
            <div className="config-form-group">
              <label className="config-form-label">Temperature</label>
              <input
                type="text"
                className="config-form-input"
                placeholder="0.7"
                value={temperature}
                onChange={(e) => setTemperature(e.target.value)}
              />
            </div>
          </div>

          {model === 'custom' && (
            <div className="config-form-group">
              <label className="config-form-label">自定义模型名称</label>
              <input
                type="text"
                className="config-form-input"
                placeholder="输入模型名称"
                value={customModel}
                onChange={(e) => setCustomModel(e.target.value)}
              />
            </div>
          )}

          <div className="config-form-row">
            <div className="config-form-group">
              <label className="config-form-label">Max Tokens</label>
              <input
                type="text"
                className="config-form-input"
                placeholder="1000"
                value={maxTokens}
                onChange={(e) => setMaxTokens(e.target.value)}
              />
            </div>
          </div>

          {testStatus && (
            <div className={`config-status ${testStatus.type}`}>
              {testStatus.type === 'success' && <Check size={16} />}
              {testStatus.message}
            </div>
          )}

          <div className="config-form-actions">
            <button
              className="config-test-btn"
              onClick={handleTest}
              disabled={isTesting}
            >
              {isTesting ? (
                <>
                  <Loader2 size={16} className="kb-spin" />
                  测试中...
                </>
              ) : (
                '测试连接'
              )}
            </button>
            <button
              className="config-save-btn"
              onClick={handleSave}
              disabled={isSaving || !testedConfig}
            >
              {isSaving ? (
                <>
                  <Loader2 size={16} className="kb-spin" />
                  保存中...
                </>
              ) : (
                '保存配置'
              )}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
